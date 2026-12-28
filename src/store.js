import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { INITIAL_STATE, STORE_KEY, PROFILE } from './data'
import { isSupabaseConfigured } from './supabase'
import { loadFromSupabase, saveToSupabase, resetStatsOnSupabase } from './sync'
import { DEFAULT_FLAGS, loadCachedFlags, fetchFlags } from './flags'

const Ctx = createContext(null)
export const useStore = () => useContext(Ctx)

export function StoreProvider({ children }) {
  const [state, setState] = useState(INITIAL_STATE)
  const [loaded, setLoaded] = useState(false)
  // Feature flags (remote config): cached values apply immediately,
  // then a background refresh from Supabase replaces them when online.
  // Defaults are all ON, so the app behaves as today until a flag is
  // actually turned off in the Supabase dashboard.
  const [flags, setFlags] = useState(DEFAULT_FLAGS)

  useEffect(() => {
    let cancelled = false
    loadCachedFlags().then((cached) => { if (!cancelled) setFlags(cached) })
    fetchFlags().then((live) => { if (!cancelled && live) setFlags(live) })
    return () => { cancelled = true }
  }, [])

  // Supabase sync guard: false until the first cloud load has landed (or
  // there is no cloud to load from), so the save effect below never pushes
  // the local seed up before the cloud data has had its chance to land.
  const supabaseReady = useRef(!isSupabaseConfigured)

  useEffect(() => {
    AsyncStorage.getItem(STORE_KEY).then((raw) => {
      if (raw) { try { setState({ ...INITIAL_STATE, ...JSON.parse(raw) }) } catch {} }
      setLoaded(true)
    })
  }, [])

  useEffect(() => {
    if (loaded) {
      AsyncStorage.setItem(STORE_KEY, JSON.stringify(state)).catch(() => {})
      // Supabase sync (no-op when not configured): after the cloud load
      // has landed, every state change is pushed up. AsyncStorage always
      // keeps a local copy, so the app works offline and with no keys.
      if (supabaseReady.current) saveToSupabase(state)
    }
  }, [state, loaded])

  // Supabase sync (no-op when not configured): on first load, pull the
  // stored books/sessions/profile over the local seed.
  useEffect(() => {
    if (!isSupabaseConfigured) return undefined
    let cancelled = false
    loadFromSupabase().then((patch) => {
      if (cancelled || !patch) { supabaseReady.current = true; return }
      setState((s) => ({ ...s, ...patch }))
      supabaseReady.current = true
    }).catch((err) => { console.error('ShelfStory: Supabase load failed, using local data:', err); supabaseReady.current = true })
    return () => { cancelled = true }
  }, [])

  const updateBook = useCallback((id, patch) => {
    setState((s) => ({ ...s, books: s.books.map((b) => (b.id === id ? { ...b, ...patch } : b)) }))
  }, [])

  const addBook = useCallback((book) => {
    setState((s) => ({ ...s, books: [book, ...s.books] }))
  }, [])

  // A session advances pagesRead, but the book is only marked 'read'
  // when the honest-completion check passes on the NEW state (pages at
  // the end AND genuine minutes at least the time the book needs at the
  // reader's measured speed). A book already 'read' stays 'read'.
  const logSession = useCallback((bookId, pages, minutes, date) => {
    setState((s) => {
      const book = s.books.find((b) => b.id === bookId)
      const newPagesRead = book ? Math.min(book.pages, (book.pagesRead || 0) + pages) : 0
      const next = {
        ...s,
        books: s.books.map((b) => (b.id === bookId ? { ...b, pagesRead: newPagesRead } : b)),
        logs: [{ bookId, date: date || new Date().toISOString().slice(0, 10), pages, minutes }, ...s.logs],
        minutesRead: s.minutesRead + minutes, extraPages: s.extraPages + pages,
      }
      if (book) {
        const done = completionFor({ ...book, pagesRead: newPagesRead }, next).complete
        next.books = next.books.map((b) => (b.id === bookId
          ? { ...b, status: book.status === 'read' ? 'read' : (done ? 'read' : b.status) }
          : b))
      }
      return next
    })
  }, [])

  const setTheme = useCallback((theme) => setState((s) => ({ ...s, theme })), [])
  const setShelf = useCallback((shelf) => setState((s) => ({ ...s, shelf: { ...s.shelf, ...shelf } })), [])
  const setProfile = useCallback((patch) => setState((s) => ({ ...s, profile: { ...s.profile, ...patch } })), [])
  const setWrap = useCallback((patch) => setState((s) => ({ ...s, wrap: { ...s.wrap, ...patch } })), [])

  const removeBook = useCallback((id) => {
    setState((s) => ({ ...s, books: s.books.filter((b) => b.id !== id) }))
  }, [])

  // Reset reading stats (user-confirmed, from the Stats screen).
  // Clears: reading logs, minutes/pages logged since install, and the
  // stats baseline (hours, pages, streak, books read this year); every
  // book's pagesRead goes back to 0. Books stay in the library - only
  // a book's status changes, and only from 'read' back to 'tbr', because
  // a book with 0 pages read is by definition not finished yet.
  // The reset is synced to Supabase directly (see resetStatsOnSupabase)
  // and the normal save effect pushes the reset state up too, so the
  // old stats cannot come back from the cloud on the next load. With
  // no Supabase configured the local reset still applies in full.
  const resetStats = useCallback(() => {
    setState((s) => ({
      ...s,
      books: s.books.map((b) => ({ ...b, pagesRead: 0, status: b.status === 'read' ? 'tbr' : b.status })),
      logs: [],
      minutesRead: 0,
      extraPages: 0,
      extraBooksRead: 0,
      stats: { hours: 0, pages: 0, streakDays: 0, booksRead: 0 },
    }))
    resetStatsOnSupabase()
  }, [])

  const value = { state, loaded, flags, updateBook, addBook, removeBook, logSession, setTheme, setShelf, setProfile, setWrap, setState, resetStats }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const pct = (b) => (b.pages ? Math.round(((b.pagesRead || 0) / b.pages) * 100) : 0)

// ---------------------------------------------------------------------------
// Honest completion: real reading speed + genuine reading time.
//
// A book is finished only when BOTH hold:
//   (a) pagesRead reaches total_pages, and
//   (b) the genuine minutes logged for that book are at least the minutes
//       the book needs at the reader's own measured speed:
//       requiredMinutes = ceil(total_pages / pagesPerMinute).
//
// Reading speed is MEASURED from the reader's own sessions: total pages
// read / total minutes spent, using only sessions with pages > 0 whose
// pace is at most MAX_READING_SPEED_PPM (2 pages a minute - faster than
// that is skimming, and it must not inflate the measured speed or shrink
// the time a book needs). Sessions with pages but no minutes, and sessions
// faster than the cap, are excluded from the speed. Time-only sessions
// (minutes with 0 pages) still count toward the book's logged minutes.
// With no qualifying sessions yet, the default speed is 1 page a minute.
//
// That means swiping through pages fast does NOT finish a book: the pages
// may reach the end, but the status stays 'reading' until the genuine
// minutes catch up. Every place that marks a book finished (logSession
// here, the Detail/Library "Finished" buttons) goes through
// completionFor() - there is no other path to 'read'.
// ---------------------------------------------------------------------------
export const MAX_READING_SPEED_PPM = 2
export const DEFAULT_READING_SPEED_PPM = 1

export function readingSpeed(state) {
  let pages = 0
  let minutes = 0
  for (const l of (state.logs || [])) {
    const m = l.minutes || 0
    const p = l.pages || 0
    if (m > 0 && p > 0 && p / m <= MAX_READING_SPEED_PPM) {
      pages += p
      minutes += m
    }
  }
  if (minutes <= 0) return null
  return { ppm: pages / minutes, pages, minutes }
}

export function bookMinutes(bookId, state) {
  return (state.logs || [])
    .filter((l) => l.bookId === bookId)
    .reduce((s, l) => s + (l.minutes || 0), 0)
}

export function completionFor(book, state) {
  const total = book.pages || 0
  const speed = readingSpeed(state)
  const ppm = speed ? speed.ppm : DEFAULT_READING_SPEED_PPM
  const requiredMinutes = total > 0 ? Math.ceil(total / ppm) : 0
  const minutesLogged = bookMinutes(book.id, state)
  const pagesDone = total > 0 && (book.pagesRead || 0) >= total
  const complete = pagesDone && minutesLogged >= requiredMinutes
  const minutesRemaining = Math.max(0, requiredMinutes - minutesLogged)
  // Human-readable reason for the UI when the book is NOT finished:
  // pages still to read, or - when the pages are done but the genuine
  // reading time is short - how many more minutes of genuine reading
  // are needed. Shown by the Detail / Library "Finished" buttons.
  const reason = complete
    ? ''
    : !pagesDone
      ? `${Math.max(0, total - (book.pagesRead || 0))} pages still to read`
      : `${minutesRemaining} more minutes of genuine reading needed`
  return {
    complete,
    requiredMinutes,
    minutesLogged,
    minutesRemaining,
    ppm,
    measured: !!speed,
    reason,
  }
}

// Displayed reading stats for a state: the stored baseline plus activity
// logged since (minutesRead / extraPages). States saved before the stats
// baseline existed fall back to the canonical PROFILE totals.
export const statsOf = (s) => {
  const base = s.stats || { hours: PROFILE.hoursRead, pages: PROFILE.pagesReadTotal, streakDays: PROFILE.streakDays, booksRead: PROFILE.goalRead }
  return {
    hours: base.hours + Math.floor((s.minutesRead || 0) / 60),
    pages: base.pages + (s.extraPages || 0),
    streakDays: base.streakDays,
    booksRead: base.booksRead,
  }
}
export const uid = () => 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
