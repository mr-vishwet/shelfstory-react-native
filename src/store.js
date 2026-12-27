import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { INITIAL_STATE, STORE_KEY } from './data'

const Ctx = createContext(null)
export const useStore = () => useContext(Ctx)

export function StoreProvider({ children }) {
  const [state, setState] = useState(INITIAL_STATE)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    AsyncStorage.getItem(STORE_KEY).then((raw) => {
      if (raw) { try { setState({ ...INITIAL_STATE, ...JSON.parse(raw) }) } catch {} }
      setLoaded(true)
    })
  }, [])

  useEffect(() => {
    if (loaded) AsyncStorage.setItem(STORE_KEY, JSON.stringify(state)).catch(() => {})
  }, [state, loaded])

  const updateBook = useCallback((id, patch) => {
    setState((s) => ({ ...s, books: s.books.map((b) => (b.id === id ? { ...b, ...patch } : b)) }))
  }, [])

  const addBook = useCallback((book) => {
    setState((s) => ({ ...s, books: [book, ...s.books] }))
  }, [])

  const logSession = useCallback((bookId, pages, minutes, date) => {
    setState((s) => ({
      ...s,
      books: s.books.map((b) => b.id === bookId ? { ...b, pagesRead: Math.min(b.pages, (b.pagesRead || 0) + pages), status: (b.pagesRead || 0) + pages >= b.pages ? 'read' : b.status } : b),
      logs: [{ bookId, date: date || new Date().toISOString().slice(0, 10), pages, minutes }, ...s.logs],
      minutesRead: s.minutesRead + minutes, extraPages: s.extraPages + pages,
    }))
  }, [])

  const setTheme = useCallback((theme) => setState((s) => ({ ...s, theme })), [])
  const setShelf = useCallback((shelf) => setState((s) => ({ ...s, shelf: { ...s.shelf, ...shelf } })), [])
  const setProfile = useCallback((patch) => setState((s) => ({ ...s, profile: { ...s.profile, ...patch } })), [])
  const setWrap = useCallback((patch) => setState((s) => ({ ...s, wrap: { ...s.wrap, ...patch } })), [])

  const removeBook = useCallback((id) => {
    setState((s) => ({ ...s, books: s.books.filter((b) => b.id !== id) }))
  }, [])

  const value = { state, loaded, updateBook, addBook, removeBook, logSession, setTheme, setShelf, setProfile, setWrap, setState }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const pct = (b) => (b.pages ? Math.round(((b.pagesRead || 0) / b.pages) * 100) : 0)
export const uid = () => 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
