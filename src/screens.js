import React, { useState, useEffect } from 'react'
import { View, Text, ScrollView, TouchableOpacity, Image, StyleSheet, Platform, Share, TextInput, BackHandler, KeyboardAvoidingView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as FileSystem from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import { useStore, pct, statsOf, completionFor } from './store'
import { themeFor, themeColors, bgFor, COLORS } from './theme'
import { PROFILE } from './data'
// Derived stats: computed from the real books/sessions, never hardcoded.
// Empty or zero when there is no real data yet - nothing is invented.
import { goalTotal, yearSummary } from './derived'
import { flagOn } from './flags'
import { Glass, H, Sub, Btn, Chip, Bar, Cover, BookRow, SourceBadge, AreaChart, Donut, ProgressRing, Stars, ConfirmModal } from './components'
import { GlobalSearch } from './search'

export function Screen({ children, scroll = true, modal }) {
  const { state } = useStore()
  const theme = themeFor(state.theme)
  const c = themeColors(theme)
  // Safe-area insets: content never sits under the notch/status bar at
  // the top or the Android gesture bar at the bottom. The KeyboardAvoidingView
  // (iOS: padding; Android: the OS resizes the window) plus
  // keyboardShouldPersistTaps keep form fields and their buttons reachable
  // while the keyboard is open.
  const insets = useSafeAreaInsets()
  const body = scroll ? (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={insets.top} style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingTop: 16 + insets.top, paddingBottom: Math.max(32, 16 + insets.bottom) }}>{children}</ScrollView>
    </KeyboardAvoidingView>
  ) : (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={insets.top} style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      {children}
    </KeyboardAvoidingView>
  )
  return (
    <View style={{ flex: 1, backgroundColor: bgFor(theme) }}>
      <Image source={theme.image} style={StyleSheet.absoluteFill} resizeMode="cover" pointerEvents="none" />
      <View style={{ flex: 1, backgroundColor: theme.dark ? 'rgba(8,6,4,0.42)' : 'rgba(255,246,233,0.34)' }}>{body}</View>
      {modal}
    </View>
  )
}
export function useTheme() {
  const { state } = useStore()
  const theme = themeFor(state.theme)
  return { theme, c: themeColors(theme) }
}

export function HomeScreen({ navigation }) {
  const { state, setShelf } = useStore()
  const { c } = useTheme()
  const { books, shelf } = state
  const prof = state.profile || PROFILE
  const goal = goalTotal(state)
  const booksRead = statsOf(state).booksRead
  const toGo = Math.max(0, goal - booksRead)
  const tbrCount = books.filter((b) => b.status === 'tbr').length
  const firstName = (prof.name || 'Aditya Bhaskar').split(' ')[0]
  const reading = books.filter((b) => b.status === 'reading')
  const featured = reading[0] || books[0]
  const sorted = [...books].sort((a, b) => shelf.sort === 'rating' ? (b.rating || 0) - (a.rating || 0) : shelf.sort === 'pages' ? b.pages - a.pages : 0)
  const w = shelf.widgets
  const [searching, setSearching] = useState(false)
  return (
    <Screen>
      {/* Header in glass: logo, greeting and search never sit on the bare photo. */}
      <Glass c={c}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Image source={require('./assets/logo.png')} style={{ width: 36, height: 36, borderRadius: 8 }} resizeMode="contain" />
          <View style={{ marginLeft: 10 }}>
            <Text style={{ fontFamily: 'Fraunces', fontSize: 22, color: c.text, fontWeight: '700' }}>ShelfStory</Text>
            <Text style={{ fontFamily: 'Inter', fontSize: 11, color: c.muted }}>V1 · Personal Use Only</Text>
          </View>
        </View>
        <H c={c} style={{ marginTop: 12 }}>Good evening, <Text style={{ color: COLORS.terra, fontStyle: 'italic' }}>{firstName}</Text></H>
        <Sub c={c}>Your library, your way. Pick up where you left off — {reading.length} books in progress.</Sub>
      </Glass>
      <View style={{ marginTop: 12 }}>
        <GlobalSearch navigation={navigation} onActiveChange={setSearching} />
      </View>

      {!searching && (
        <>
          <View style={{ flexDirection: 'row', marginTop: 12 }}>
            <Btn label="+ Add Book" primary onPress={() => navigation.navigate('AddBook')} style={{ flex: 1, marginRight: 6 }} />
            <Btn label="Manual Entry" onPress={() => navigation.navigate('ManualEntry')} style={{ flex: 1, marginLeft: 6 }} />
          </View>

          {w.reading && featured && (
            <Glass c={c} style={{ marginTop: 14 }}>
              <Text style={{ fontFamily: 'Inter', fontSize: 11, letterSpacing: 1, color: c.muted }}>CURRENTLY READING</Text>
              <View style={{ flexDirection: 'row', marginTop: 10 }}>
                <Cover book={featured} w={64} h={96} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={{ fontFamily: 'Fraunces', fontSize: 18, color: c.text, fontWeight: '700' }}>{featured.title}</Text>
                  <Text style={{ fontFamily: 'Inter', fontSize: 13, color: c.muted }}>by {featured.author}</Text>
                  <Bar c={c} value={pct(featured)} style={{ marginTop: 10 }} />
                  <Text style={{ fontFamily: 'Inter', fontSize: 13, color: c.text, marginTop: 6, fontWeight: '700' }}>{pct(featured)}% · {featured.pagesRead} of {featured.pages} pages</Text>
                </View>
              </View>
              <Btn label="Continue →" primary onPress={() => navigation.navigate('Detail', { id: featured.id })} style={{ marginTop: 12 }} />
            </Glass>
          )}

          <Glass c={c} style={{ marginTop: 14 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <H c={c} style={{ fontSize: 22 }}>Your Shelf</H>
              <TouchableOpacity onPress={() => navigation.navigate('Library')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ color: COLORS.terra, fontFamily: 'Inter', fontWeight: '700' }}>View All →</Text></TouchableOpacity>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
              {['wood', 'grid', 'spines'].map((s) => (
                <Chip key={s} c={c} label={s === 'wood' ? 'Wood' : s === 'grid' ? 'Minimal Grid' : 'Spines'} active={shelf.style === s} onPress={() => setShelf({ style: s })} />
              ))}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {['recent', 'rating', 'pages'].map((s) => (
                <Chip key={s} c={c} label={s === 'recent' ? 'Recently Added' : s === 'rating' ? 'Rating' : 'Pages'} active={shelf.sort === s} onPress={() => setShelf({ sort: s })} />
              ))}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 }}>
              {['comfortable', 'compact'].map((d) => (
                <Chip key={d} c={c} label={d === 'comfortable' ? 'Comfortable' : 'Compact'} active={shelf.density === d} onPress={() => setShelf({ density: d })} />
              ))}
            </View>
            <Text style={{ fontFamily: 'Inter', fontSize: 12, color: c.muted }}>{books.length} books · {shelf.style} · {shelf.density}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 12 }}>
              {sorted.map((b) => (
                <TouchableOpacity key={b.id} onPress={() => navigation.navigate('Detail', { id: b.id })} style={{ width: '25%', padding: 4, alignItems: 'center' }}>
                  {shelf.style === 'spines'
                    ? <View style={{ width: 34, height: 110, backgroundColor: b.color || COLORS.brown, borderRadius: 4, justifyContent: 'center', padding: 3 }}><Text style={{ color: '#FFF6E9', fontSize: 9, fontFamily: 'Inter', fontWeight: '700' }} numberOfLines={4}>{b.title}</Text></View>
                    : <Cover book={b} w={shelf.density === 'compact' ? 48 : 64} h={shelf.density === 'compact' ? 72 : 96} />}
                  <Text style={{ fontFamily: 'Inter', fontSize: 11, color: c.text, marginTop: 4, textAlign: 'center' }} numberOfLines={2}>{b.title}</Text>
                  <Text style={{ fontFamily: 'Inter', fontSize: 10, color: c.muted }}>{b.source === 'ebook' ? 'Free Ebook' : 'Paperback'}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </Glass>

          <View style={{ flexDirection: 'row', marginTop: 14 }}>
            {w.streak && (
              <Glass c={c} style={{ flex: 1, marginRight: 7 }}>
                <Text style={{ fontSize: 22 }}>🔥</Text>
                <Text style={{ fontFamily: 'Fraunces', fontSize: 22, color: c.text, fontWeight: '700' }}>{statsOf(state).streakDays} <Text style={{ fontSize: 14 }}>days</Text></Text>
                <Sub c={c}>Reading streak — keep it going!</Sub>
                <Text style={{ fontFamily: 'Inter', color: c.muted, fontSize: 12, marginTop: 6 }}>M  T  W  T  F  S  S</Text>
              </Glass>
            )}
            {w.goal && (
              <Glass c={c} style={{ flex: 1, marginLeft: 7 }}>
                <Text style={{ fontFamily: 'Inter', fontSize: 11, letterSpacing: 1, color: c.muted }}>GOAL</Text>
                <Text style={{ fontFamily: 'Fraunces', fontSize: 22, color: c.text, fontWeight: '700', marginTop: 6 }}>{booksRead} <Text style={{ fontSize: 14 }}>of {goal}</Text></Text>
                <Bar c={c} value={Math.round((booksRead / goal) * 100)} style={{ marginTop: 8 }} />
                <Sub c={c}>books · 2026 Reading Goal — {toGo} to go</Sub>
              </Glass>
            )}
          </View>
          {w.shuffle && (
            <Glass c={c} style={{ marginTop: 14 }}>
              <Text style={{ fontFamily: 'Inter', fontSize: 11, letterSpacing: 1, color: c.muted }}>TBR SHUFFLE</Text>
              <Text style={{ fontFamily: 'Fraunces', fontSize: 22, color: c.text, fontWeight: '700', marginTop: 6 }}>{tbrCount} waiting</Text>
              <Sub c={c}>Ready to discover your next book?</Sub>
              <Btn label="Shuffle Now" primary onPress={() => navigation.navigate('Shuffle')} style={{ marginTop: 10 }} />
            </Glass>
          )}

          <Glass c={c} style={{ marginTop: 14 }}>
            <Text style={{ fontFamily: 'Inter', fontWeight: '700', fontSize: 16, color: c.text }}>Home widgets</Text>
            <Sub c={c}>Choose what shows on this screen.</Sub>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 }}>
              {Object.entries({ reading: 'Currently Reading', streak: 'Streak', goal: 'Goal', shuffle: 'TBR Shuffle' }).map(([k, label]) => (
                <Chip key={k} c={c} label={label} active={w[k]} onPress={() => setShelf({ widgets: { ...w, [k]: !w[k] } })} />
              ))}
            </View>
          </Glass>
        </>
      )}
    </Screen>
  )
}

export function LibraryScreen({ navigation }) {
  const { state, updateBook, removeBook, flags } = useStore()
  const { c } = useTheme()
  const [filter, setFilter] = useState('all')
  const [source, setSource] = useState('all')
  const [sort, setSort] = useState('recent')
  const [searching, setSearching] = useState(false)
  const [confirming, setConfirming] = useState(null)
  const [readMsg, setReadMsg] = useState('')
  // Android hardware back while the Remove confirmation is open dismisses
  // the modal instead of popping the screen (React Navigation's default
  // stack back would navigate away with the modal still logically open).
  useEffect(() => {
    if (!confirming) return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setConfirming(null); return true })
    return () => sub.remove()
  }, [confirming])
  const counts = { all: state.books.length, tbr: state.books.filter((b) => b.status === 'tbr').length, reading: state.books.filter((b) => b.status === 'reading').length, read: state.books.filter((b) => b.status === 'read').length, favorites: state.books.filter((b) => b.favorite).length }
  const books = state.books
    .filter((b) => (filter === 'all' ? true : filter === 'favorites' ? b.favorite : b.status === filter) && (source === 'all' ? true : b.source === source))
    .sort((a, b) => (sort === 'rating' ? (b.rating || 0) - (a.rating || 0) : sort === 'pages' ? b.pages - a.pages : sort === 'title' ? a.title.localeCompare(b.title) : 0))
  const readNow = (b) => {
    // The online reader is behind the reader_enabled flag; when it is
    // off, even ebooks open the reading timer instead.
    if (b.source === 'ebook' && flagOn(flags, 'reader_enabled')) navigation.navigate('Reader', { id: b.id })
    else navigation.navigate('Reading', { id: b.id })
  }
  // "✓ Read" goes through the same honest-completion check as
  // logSession: pages done but genuine reading time short means the
  // book is NOT finished yet, and the screen says so.
  const markRead = (b) => {
    const check = completionFor(b, state)
    if (check.complete) {
      updateBook(b.id, { status: 'read', pagesRead: b.pages })
      setReadMsg('')
    } else {
      setReadMsg(`"${b.title}" is not finished yet — ${check.reason}`)
    }
  }
  const confirmRemove = (b) => setConfirming(b)
  const modal = confirming ? (
    <ConfirmModal c={c} title="Remove book?" message={`${confirming.title} will be removed from your library.`} confirmLabel="Remove"
      onCancel={() => setConfirming(null)}
      onConfirm={() => { removeBook(confirming.id); setConfirming(null) }} />
  ) : null
  return (
    <Screen modal={modal}>
      <Glass c={c}>
        <H c={c}>My Shelves &amp; Lists</H>
        <Sub c={c}>Your personal library. Only for you — no account needed beyond this device.</Sub>
      </Glass>
      <View style={{ marginTop: 12 }}>
        <GlobalSearch navigation={navigation} onActiveChange={setSearching} />
      </View>
      {!searching && (
        <>
      <Glass c={c} style={{ marginTop: 12 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {Object.entries({ all: 'All', tbr: 'TBR', reading: 'Currently Reading', read: 'Read', favorites: 'Wishlist' }).map(([k, label]) => (
            <Chip key={k} c={c} label={`${label} (${counts[k]})`} active={filter === k} onPress={() => setFilter(k)} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {['all', 'ebook', 'paperback'].map((s) => (
            <Chip key={s} c={c} label={s === 'all' ? 'All sources' : s === 'ebook' ? 'Free Ebook' : 'Paperback'} active={source === s} onPress={() => setSource(s)} />
          ))}
        </View>
        <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: c.text, marginTop: 4 }}>Sort</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>
          {Object.entries({ recent: 'Recently Added', rating: 'Rating', pages: 'Pages', title: 'A–Z' }).map(([k, label]) => (
            <Chip key={k} c={c} label={label} active={sort === k} onPress={() => setSort(k)} />
          ))}
        </View>
      </Glass>
      {books.length === 0 ? (
        <Glass c={c} style={{ marginTop: 8 }}><Sub c={c}>No books on this shelf yet.</Sub></Glass>
      ) : (
        <>
          {readMsg ? <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: COLORS.terra, marginTop: 8 }}>{readMsg}</Text> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 }}>
            {books.map((b) => (
            <View key={b.id} style={{ width: '47%', margin: '1.5%', borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: c.border, backgroundColor: c.card, padding: 10 }}>
              <TouchableOpacity onPress={() => navigation.navigate('Detail', { id: b.id })} style={{ alignItems: 'center' }}>
                <Cover book={b} w={110} h={165} />
                <Text style={{ fontFamily: 'Fraunces', fontSize: 15, color: c.text, fontWeight: '700', marginTop: 8, textAlign: 'center' }} numberOfLines={2}>{b.title}</Text>
                <Text style={{ fontFamily: 'Inter', fontSize: 12, color: c.muted, marginTop: 2, textAlign: 'center' }} numberOfLines={1}>{b.author}</Text>
                <View style={{ marginTop: 4 }}><Stars rating={b.rating} /></View>
              </TouchableOpacity>
              <Bar c={c} value={pct(b)} style={{ marginTop: 8 }} />
              <Text style={{ fontFamily: 'Inter', fontSize: 11, color: c.muted, marginTop: 4, textAlign: 'center' }}>{pct(b)}% · {b.pagesRead || 0} of {b.pages} pages</Text>
              <Text style={{ fontFamily: 'Inter', fontSize: 11, fontWeight: '700', color: COLORS.terra, marginTop: 2, textAlign: 'center' }}>{b.source === 'ebook' ? 'Free Ebook' : 'Paperback'}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 }}>
                <TouchableOpacity onPress={() => readNow(b)} style={{ width: '48%', marginRight: '4%', backgroundColor: COLORS.terra, borderRadius: 8, paddingVertical: 10, minHeight: 44, justifyContent: 'center', alignItems: 'center', marginBottom: 6 }}>
                  <Text style={{ fontFamily: 'Inter', fontSize: 11, fontWeight: '700', color: '#fff' }}>Read Now</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => updateBook(b.id, { status: 'reading' })} style={{ width: '48%', borderWidth: 1, borderColor: COLORS.terra, backgroundColor: c.cardSolid, borderRadius: 8, paddingVertical: 10, minHeight: 44, justifyContent: 'center', alignItems: 'center', marginBottom: 6 }}>
                  <Text style={{ fontFamily: 'Inter', fontSize: 11, fontWeight: '700', color: c.text }}>→ Reading</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => markRead(b)} style={{ width: '48%', marginRight: '4%', borderWidth: 1, borderColor: COLORS.terra, backgroundColor: c.cardSolid, borderRadius: 8, paddingVertical: 10, minHeight: 44, justifyContent: 'center', alignItems: 'center' }}>
                  <Text style={{ fontFamily: 'Inter', fontSize: 11, fontWeight: '700', color: c.text }}>✓ Read</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => confirmRemove(b)} style={{ width: '48%', borderWidth: 1, borderColor: c.border, backgroundColor: c.cardSolid, borderRadius: 8, paddingVertical: 10, minHeight: 44, justifyContent: 'center', alignItems: 'center' }}>
                  <Text style={{ fontFamily: 'Inter', fontSize: 11, fontWeight: '700', color: c.muted }}>Remove</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
          </View>
        </>
      )}
      <Btn label="+ Add Book" primary onPress={() => navigation.navigate('AddBook')} style={{ marginTop: 14 }} />
        </>
      )}
    </Screen>
  )
}

const MOODS = {
  Light: (b) => b.genre === 'Fiction' || b.genre === 'Self Help',
  Thrilling: (b) => b.genre === 'Sci-Fi',
  Deep: (b) => b.pages >= 400 || b.genre === 'Biography',
  'Short Read': (b) => b.pages <= 300,
}

export function ShuffleScreen({ navigation }) {
  const { state, flags } = useStore()
  const { c } = useTheme()
  const [revealed, setRevealed] = useState(null)
  const [mood, setMood] = useState(null)
  const [under300, setUnder300] = useState(false)
  const [ebookOnly, setEbookOnly] = useState(false)
  const tbr = state.books.filter((b) => b.status === 'tbr')
  // Every chip actually filters the pool the shuffle draws from.
  const pool = tbr.filter((b) =>
    (!mood || MOODS[mood](b)) && (!under300 || b.pages <= 300) && (!ebookOnly || b.source === 'ebook'))
  const pick = (excludeId) => {
    const from = pool.filter((b) => b.id !== excludeId)
    const list = from.length ? from : pool
    if (!list.length) return
    setRevealed(list[Math.floor(Math.random() * list.length)])
  }
  const shuffle = () => pick(revealed?.id)
  const toggleMood = (m) => { setMood(mood === m ? null : m); setRevealed(null) }
  return (
    <Screen>
      <Glass c={c}>
        <H c={c}>TBR Shuffle</H>
        <Sub c={c}>Your next adventure is waiting. Filters apply to your personal list only.</Sub>
      </Glass>
      <Glass c={c} style={{ marginTop: 12 }}>
        <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: c.text }}>Mood</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>
          {Object.keys(MOODS).map((m) => <Chip key={m} c={c} label={m} active={mood === m} onPress={() => toggleMood(m)} />)}
        </View>
        <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: c.text, marginTop: 4 }}>Reading Source</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>
          <Chip c={c} label="Pages under 300" active={under300} onPress={() => { setUnder300(!under300); setRevealed(null) }} />
          <Chip c={c} label="Free Ebook" active={ebookOnly} onPress={() => { setEbookOnly(!ebookOnly); setRevealed(null) }} />
        </View>
        <Text style={{ fontFamily: 'Inter', fontSize: 13, color: c.muted, marginTop: 4 }}>{pool.length} of {tbr.length} TBR books match your filters</Text>
      </Glass>
      {!revealed ? (
        pool.length === 0 ? (
          <Glass c={c} style={{ marginTop: 14, alignItems: 'center', paddingVertical: 28 }}>
            <Text style={{ fontFamily: 'Fraunces', fontSize: 22, color: c.text, fontWeight: '700', textAlign: 'center' }}>No books match those filters</Text>
            <Sub c={c}>Try clearing a filter to widen the draw.</Sub>
            <Btn label="Clear Filters" primary onPress={() => { setMood(null); setUnder300(false); setEbookOnly(false) }} style={{ marginTop: 14 }} />
          </Glass>
        ) : (
          // Dark spotlight stage: near-black card, cream "?" mystery card in
          // the middle, your real TBR covers dimmed around it.
          <View style={{ marginTop: 14, borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,246,233,0.22)', backgroundColor: '#0b0806', padding: 16, alignItems: 'center' }}>
            <Text style={{ fontFamily: 'Inter', fontSize: 11, letterSpacing: 2, color: 'rgba(255,246,233,0.7)' }}>SPOTLIGHT · YOUR TBR</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 14 }}>
              {pool[0] && <View style={{ opacity: 0.55, marginRight: 10 }}><Cover book={pool[0]} w={52} h={78} /></View>}
              <View style={{ width: 104, height: 156, borderRadius: 12, borderWidth: 2, borderStyle: 'dashed', borderColor: '#FFF6E9', backgroundColor: '#1c130c', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontFamily: 'Fraunces', fontSize: 72, color: '#FFF6E9', fontWeight: '700' }}>?</Text>
              </View>
              {pool[1] && <View style={{ opacity: 0.55, marginLeft: 10 }}><Cover book={pool[1]} w={52} h={78} /></View>}
            </View>
            {pool.length > 2 && (
              <View style={{ flexDirection: 'row', marginTop: 12 }}>
                {pool.slice(2).map((b) => (
                  <View key={b.id} style={{ opacity: 0.55, marginHorizontal: 6 }}><Cover book={b} w={44} h={66} /></View>
                ))}
              </View>
            )}
            <Text style={{ fontFamily: 'Fraunces', fontSize: 22, color: '#FFF6E9', fontWeight: '700', marginTop: 16, textAlign: 'center' }}>Your next adventure is waiting</Text>
            <Text style={{ fontFamily: 'Inter', fontSize: 14, color: 'rgba(255,246,233,0.75)', marginTop: 4 }}>{pool.length} book{pool.length === 1 ? '' : 's'} waiting on your TBR</Text>
            <Btn label="Shuffle My TBR" primary onPress={shuffle} style={{ marginTop: 14 }} />
          </View>
        )
      ) : (
        <Glass c={c} style={{ marginTop: 14 }}>
          <View style={{ flexDirection: 'row' }}>
            <Cover book={revealed} w={96} h={144} />
            <View style={{ flex: 1, marginLeft: 14 }}>
              <Text style={{ fontFamily: 'Fraunces', fontSize: 22, color: c.text, fontWeight: '700' }}>{revealed.title}</Text>
              <Text style={{ fontFamily: 'Inter', fontSize: 14, color: c.muted }}>by {revealed.author}</Text>
              <Text style={{ fontFamily: 'Inter', fontSize: 13, color: c.muted, marginTop: 4 }}>{revealed.pages} pages{revealed.rating ? ` · ${revealed.rating} ★` : ''}</Text>
              <View style={{ marginTop: 8 }}><SourceBadge c={c} source={revealed.source} /></View>
            </View>
          </View>
          <Sub c={c} style={{ marginTop: 12 }}>{revealed.summary}</Sub>
          <Text style={{ fontFamily: 'Inter', fontWeight: '700', color: c.text, marginTop: 10 }}>Why this book</Text>
          <Sub c={c}>✓ On your TBR{mood ? ` · matches your ${mood} mood` : ''}{under300 ? ' · under 300 pages' : ''}{ebookOnly ? ' · Free Ebook' : ''}{'\n'}✓ {revealed.genre} · a change from what you are reading now</Sub>
          <Btn label="Start Reading Now" primary onPress={() => navigation.navigate(revealed.source === 'ebook' && flagOn(flags, 'reader_enabled') ? 'Reader' : 'Reading', { id: revealed.id })} style={{ marginTop: 12 }} />
          <Btn label="Shuffle Again" onPress={shuffle} style={{ marginTop: 8 }} />
        </Glass>
      )}
      <View style={{ backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 10, marginTop: 12 }}>
        <Sub c={c}>Your library stays yours.</Sub>
      </View>
    </Screen>
  )
}

export function StatsScreen() {
  const { state, resetStats, flags } = useStore()
  const { c, theme } = useTheme()
  const [chartMode, setChartMode] = useState('books')
  const [exportMsg, setExportMsg] = useState('')
  const [confirmingReset, setConfirmingReset] = useState(false)
  const [resetMsg, setResetMsg] = useState('')
  const stats = statsOf(state)
  const hours = stats.hours
  const pagesTotal = stats.pages
  // Every number on this screen is derived from the real books and
  // reading sessions (src/derived.js). Empty or zero when there is no
  // real data yet - nothing is invented.
  const d = yearSummary(state)
  const top5 = [...state.books].sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 5)
  // weekMinutes is already [{ m: 'Mon', n: minutes }, ...] for Mon-Sun.
  const weekData = d.weekMinutes
  const weekTotal = d.weekMinutes.reduce((s, x) => s + x.n, 0)
  const bestIdx = d.weekMinutes.reduce((bi, x, i) => (x.n > d.weekMinutes[bi].n ? i : bi), 0)
  const bestDayName = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][bestIdx]
  const bestDayMinutes = d.weekMinutes[bestIdx].n

  const exportStats = async () => {
    const text = [
      'ShelfStory — Reading Stats',
      '',
      `Books read: ${stats.booksRead} of ${d.goalTotal}`,
      `Pages read: ${pagesTotal.toLocaleString('en-US')}`,
      `Hours read: ${hours} · Streak: ${stats.streakDays} days`,
      `Top book: ${d.topBook || '—'} · Top author: ${d.topAuthor || '—'}`,
      `Favourite genre: ${d.favoriteGenre || '—'}`,
      `Free Ebook: ${d.sourceSplit.ebookBooks} books, ${d.sourceSplit.ebookHours}h · Paperback: ${d.sourceSplit.paperbackBooks} books, ${d.sourceSplit.paperbackHours}h`,
      `Minutes this week: ${weekTotal}`,
    ].join('\n')
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
      const a = document.createElement('a')
      a.href = url
      a.download = 'shelfstory-2026-stats.txt'
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setExportMsg('✓ Stats exported as shelfstory-2026-stats.txt')
      return
    }
    // Native: write the stats file and open the system share sheet —
    // there is no browser download on a phone.
    try {
      const uri = (FileSystem.cacheDirectory || '') + 'shelfstory-2026-stats.txt'
      await FileSystem.writeAsStringAsync(uri, text)
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri)
        setExportMsg('✓ Stats file shared from this device')
      } else {
        await Share.share({ message: text })
        setExportMsg('✓ Stats shared')
      }
    } catch (e) {
      try {
        await Share.share({ message: text })
        setExportMsg('✓ Stats shared')
      } catch {
        setExportMsg('Export failed — try again.')
      }
    }
  }
  // Genre counts of the FINISHED books only (derived.readGenreSplit):
  // the counts are exact and sum to booksRead (all zero when nothing
  // is finished yet - the donut then shows the empty-state note below).
  const genreCounts = d.readGenreSplit
  // The monthly chart and the donut count only what the library rows
  // prove: finishes with a recorded date (monthly) and finished rows
  // (donut). The headline total (stats.booksRead) is the pre-app
  // baseline, so the two never agree on seed data — say so instead of
  // letting the screen contradict itself.
  const datedFinished = d.monthlyBooks.reduce((s, m) => s + m.n, 0)
  const genreTotal = genreCounts.reduce((s, g) => s + g.count, 0)
  // Streak heatmap: the last 4 weeks as a grid. The most recent
  // streakDays are filled; the older days are empty.
  const heatDays = Array.from({ length: 28 }, (_, i) => ({ filled: i >= 28 - stats.streakDays }))
  const decBooks = d.monthlyBooks.find((m) => m.m === 'Dec')?.n || 0
  const statCards = [
    { n: String(stats.booksRead), label: 'Books Read This Year', sub: `of ${d.goalTotal} goal · ${d.goalTotal - stats.booksRead} to go`, delta: `▲ ${decBooks} in December` },
    { n: String(stats.streakDays), label: 'Reading Streak (days)', sub: 'days in a row', delta: `${stats.streakDays} of the last 28 days` },
    { n: String(hours), label: 'Total Time Read (hrs)', sub: `${d.sourceSplit.ebookHours}h ebooks · ${d.sourceSplit.paperbackHours}h paperback`, delta: `≈ ${Math.round(hours / 12)}h a month` },
    { n: pagesTotal.toLocaleString('en-US'), label: 'Pages Read', sub: `across ${stats.booksRead} book${stats.booksRead === 1 ? '' : 's'}`, delta: `≈ ${stats.booksRead ? Math.round(pagesTotal / stats.booksRead) : 0} pages a book` },
  ]
  // Reset stats asks first, in the app's own ConfirmModal (Alert.alert
  // is a no-op on web). Resetting clears the logs, hours, pages and
  // streak and sets every book back to 0 pages read; the books stay.
  const modal = confirmingReset ? (
    <ConfirmModal c={c} title="Reset reading stats?"
      message="This clears your reading logs, total hours, total pages and streak, and sets every book back to 0 pages read. Your books stay in your library. This cannot be undone."
      confirmLabel="Reset"
      onCancel={() => setConfirmingReset(false)}
      onConfirm={() => { resetStats(); setConfirmingReset(false); setResetMsg('✓ Stats reset — your books are still in your library') }} />
  ) : null
  return (
    <Screen modal={modal}>
      <Glass c={c}>
        <H c={c}>Analytics Dashboard</H>
        <Sub c={c}>Your data stays on your device.</Sub>
        <View style={{ flexDirection: 'row', marginTop: 10 }}>
          <Btn label="Export Stats" onPress={exportStats} style={{ flex: 1, marginRight: 6 }} />
          {flagOn(flags, 'reset_stats_enabled') && (
            <Btn label="Reset Stats" onPress={() => setConfirmingReset(true)} style={{ flex: 1, marginLeft: 6 }} />
          )}
        </View>
        {exportMsg ? <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: COLORS.terra, marginTop: 8 }}>{exportMsg}</Text> : null}
        {resetMsg ? <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: COLORS.terra, marginTop: 8 }}>{resetMsg}</Text> : null}
      </Glass>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 12 }}>
        {statCards.map((s) => (
          <Glass key={s.label} c={c} style={{ width: '47%', margin: '1.5%' }}>
            <Text style={{ fontFamily: 'Fraunces', fontSize: 24, color: c.text, fontWeight: '700' }}>{s.n}</Text>
            <Sub c={c}>{s.label}</Sub>
            <Text style={{ fontFamily: 'Inter', fontSize: 12, color: c.muted, marginTop: 6 }}>{s.sub}</Text>
            <Text style={{ fontFamily: 'Inter', fontSize: 12, fontWeight: '700', color: COLORS.terra, marginTop: 2 }}>{s.delta}</Text>
          </Glass>
        ))}
      </View>
      <Glass c={c} style={{ marginTop: 14 }}>
        <Text style={{ fontFamily: 'Inter', fontWeight: '700', color: c.text }}>Monthly Reading Activity</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 }}>
          <Chip c={c} label="Books per month" active={chartMode === 'books'} onPress={() => setChartMode('books')} />
          <Chip c={c} label="Minutes per week" active={chartMode === 'minutes'} onPress={() => setChartMode('minutes')} />
        </View>
        <View style={{ marginTop: 12 }}>
          <AreaChart c={c} data={chartMode === 'books' ? d.monthlyBooks : weekData} height={140} />
        </View>
        <Text style={{ fontFamily: 'Inter', fontSize: 12, color: c.muted, marginTop: 6 }}>
          {chartMode === 'books' ? (datedFinished === 0 ? 'No dated finishes in 2026 yet' : `${datedFinished} finished in 2026 with a recorded date`) + (d.mostReadMonth ? ` · most in ${d.mostReadMonth}` : '') : weekTotal === 0 ? 'No reading logged this week yet' : `${weekTotal} minutes this week · best day ${bestDayName} (${bestDayMinutes} min)`}
        </Text>
        {chartMode === 'books' && stats.booksRead > datedFinished ? (
          <Sub c={c} style={{ marginTop: 4 }}>Your {stats.booksRead} finished books in total predate the app, so they have no finish date and don&apos;t appear by month.</Sub>
        ) : null}
      </Glass>
      <Glass c={c} style={{ marginTop: 14 }}>
        <Text style={{ fontFamily: 'Inter', fontWeight: '700', color: c.text }}>Reading Source</Text>
        <View style={{ flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', marginTop: 12 }}>
          <View style={{ width: `${d.sourceSplit.ebookPct}%`, backgroundColor: COLORS.terra }} />
          <View style={{ width: `${d.sourceSplit.paperbackPct}%`, backgroundColor: COLORS.brown }} />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
          <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: COLORS.terra }}>Free Ebook · {d.sourceSplit.ebookPct}%</Text>
          <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: COLORS.brown }}>Paperback · {d.sourceSplit.paperbackPct}%</Text>
        </View>
        <Sub c={c} style={{ marginTop: 6 }}>Free Ebook · {d.sourceSplit.ebookBooks} books · {d.sourceSplit.ebookHours} hours</Sub>
        <Sub c={c}>Paperback · {d.sourceSplit.paperbackBooks} books · {d.sourceSplit.paperbackHours} hours</Sub>
      </Glass>
      <Glass c={c} style={{ marginTop: 14 }}>
        <Text style={{ fontFamily: 'Inter', fontWeight: '700', color: c.text }}>Genre Breakdown</Text>
        {genreTotal === 0 ? (
          <Sub c={c} style={{ marginTop: 8 }}>No finished books yet — the breakdown appears once you finish a book.</Sub>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12 }}>
              <Donut segments={genreCounts} size={150} thickness={22} centerTop={String(genreTotal)} centerBottom="books" centerColor={c.text} centerMuted={c.muted} />
              <View style={{ flex: 1, marginLeft: 16 }}>
                {genreCounts.map((g) => (
                  <View key={g.name} style={{ marginBottom: 10 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: g.color, marginRight: 8 }} />
                      <Text style={{ fontFamily: 'Inter', fontSize: 14, color: c.text }}>{g.name}</Text>
                    </View>
                    <Text style={{ fontFamily: 'Inter', fontSize: 12, color: c.muted, marginLeft: 20 }}>{g.count} books · {g.pct}%</Text>
                  </View>
                ))}
              </View>
            </View>
            {stats.booksRead > genreTotal ? (
              <Sub c={c} style={{ marginTop: 8 }}>Showing {genreTotal} finished {genreTotal === 1 ? 'book' : 'books'} from your library · {stats.booksRead} finished in total.</Sub>
            ) : null}
          </>
        )}
      </Glass>
      <Glass c={c} style={{ marginTop: 14 }}>
        <Text style={{ fontFamily: 'Inter', fontWeight: '700', color: c.text }}>Streak heatmap — {stats.streakDays} days</Text>
        <Sub c={c} style={{ marginTop: 4 }}>Last 4 weeks · the filled days are your current {stats.streakDays}-day streak.</Sub>
        <View style={{ marginTop: 10 }}>
          {[0, 1, 2, 3].map((week) => (
            <View key={week} style={{ flexDirection: 'row', marginBottom: 6 }}>
              {heatDays.slice(week * 7, week * 7 + 7).map((d, i) => (
                <View key={i} style={{ flex: 1, height: 34, borderRadius: 6, marginHorizontal: 3, backgroundColor: d.filled ? COLORS.terra : c.barTrack }} />
              ))}
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 }}>
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
            <Text key={d} style={{ fontFamily: 'Inter', fontSize: 10, color: c.muted, flex: 1, textAlign: 'center' }}>{d}</Text>
          ))}
        </View>
      </Glass>
      <Glass c={c} style={{ marginTop: 14 }}>
        <Text style={{ fontFamily: 'Inter', fontWeight: '700', color: c.text }}>Top 5 Books This Year</Text>
        {top5.map((b, i) => (
          <View key={b.id} style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12 }}>
            <Text style={{ fontFamily: 'Fraunces', fontSize: 18, fontWeight: '700', color: COLORS.terra, width: 22 }}>{i + 1}</Text>
            <Cover book={b} w={40} h={60} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={{ fontFamily: 'Fraunces', fontSize: 15, color: c.text, fontWeight: '700' }} numberOfLines={1}>{b.title}</Text>
              <Text style={{ fontFamily: 'Inter', fontSize: 12, color: c.muted }}>{b.author} · {b.pages} pages</Text>
              <View style={{ marginTop: 2 }}><Stars rating={b.rating} size={12} /></View>
            </View>
          </View>
        ))}
      </Glass>
      <Glass c={c} style={{ marginTop: 14 }}>
        <Text style={{ fontFamily: 'Inter', fontWeight: '700', color: c.text }}>This week · minutes per day</Text>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 80, marginTop: 10 }}>
          {d.weekMinutes.map((day, i) => <View key={i} style={{ flex: 1, alignItems: 'center' }}><View style={{ width: 16, height: (day.n / Math.max(...d.weekMinutes.map((x) => x.n), 1)) * 55, backgroundColor: COLORS.terra, borderRadius: 4 }} /><Text style={{ fontSize: 9, color: c.muted, marginTop: 3 }}>{['M', 'T', 'W', 'T', 'F', 'S', 'S'][i]}</Text></View>)}
        </View>
      </Glass>
    </Screen>
  )
}

export function ProfileScreen({ navigation }) {
  const { state, setTheme, setProfile, setWrap } = useStore()
  const { c, theme } = useTheme()
  const prof = state.profile || PROFILE
  // Displayed stats (baseline + logged activity); see statsOf in store.js.
  const disp = statsOf(state)
  // Year summary derived from the real books/sessions (src/derived.js):
  // top book/author, favourite genre, most-read month, source split.
  // Empty strings when there is no real data yet - nothing is invented.
  const d = yearSummary(state)
  const quote = prof.quote || PROFILE.quote
  const maxMonth = d.monthlyBooks.reduce((a, m) => (m.n > a.n ? m : a), { m: '', n: 0 })
  const wrap = state.wrap || { topBook: true, months: true, quote: true, source: true }
  const initials = (prof.name || 'A').split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()
  const [savedMsg, setSavedMsg] = useState('')
  const [exportMsg, setExportMsg] = useState('')
  const [editing, setEditing] = useState(false)
  const [editName, setEditName] = useState('')
  const [editBio, setEditBio] = useState('')
  const [profileMsg, setProfileMsg] = useState('')
  const [customizing, setCustomizing] = useState(false)

  const saveProfile = () => {
    if (!editName.trim()) { setProfileMsg('Name is required'); return }
    setProfile({ name: editName.trim(), bio: editBio.trim() })
    setEditing(false)
    setProfileMsg('✓ Profile saved')
  }

  const wrapText = () => {
    const lines = [
      'ShelfStory — My 2026 in Books',
      `${prof.name} · ${prof.bio}`,
      '',
      `Books read: ${disp.booksRead} of ${d.goalTotal}`,
      `Pages read: ${disp.pages.toLocaleString('en-US')}`,
      `Hours read: ${disp.hours} · Streak: ${disp.streakDays} days`,
    ]
    if (wrap.topBook && d.topBook) {
      lines.push(`Top book: ${d.topBook}`)
      lines.push(`Top author: ${d.topAuthor}`)
    }
    if (wrap.months && d.mostReadMonth) lines.push(`Most read month: ${d.mostReadMonth}`)
    if (wrap.source) lines.push(`Free Ebook: ${d.sourceSplit.ebookBooks} books, ${d.sourceSplit.ebookHours}h · Paperback: ${d.sourceSplit.paperbackBooks} books, ${d.sourceSplit.paperbackHours}h`)
    if (d.favoriteGenre) lines.push(`Favourite genre: ${d.favoriteGenre}`)
    if (wrap.quote) lines.push(`"${quote}"`)
    return lines.join('\n')
  }

  const downloadOnWeb = (filename, blob) => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return false
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return true
  }

  // Draws the wrap card to a real PNG (web only).
  const renderWrapPng = () => new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas')
    canvas.width = 780
    canvas.height = 1240
    const x = canvas.getContext('2d')
    if (!x) { reject(new Error('no canvas')); return }
    x.fillStyle = '#FFF6E9'
    x.fillRect(0, 0, 780, 1240)
    x.fillStyle = '#E85D3D'
    x.fillRect(0, 0, 780, 14)
    x.textAlign = 'left'
    x.fillStyle = '#191410'
    x.font = '700 56px Georgia, serif'
    x.fillText('My 2026 in Books', 48, 112)
    x.fillStyle = '#8B5E34'
    x.font = '28px Georgia, serif'
    x.fillText(`ShelfStory · ${prof.name}`, 48, 160)
    const stats = [[String(disp.booksRead), 'books read'], [String(disp.hours), 'hours'], [String(disp.streakDays), 'day streak'], [disp.pages.toLocaleString('en-US'), 'pages']]
    stats.forEach((s, i) => {
      const bx = 48 + (i % 2) * 348
      const by = 208 + Math.floor(i / 2) * 140
      x.fillStyle = '#ffffff'
      x.fillRect(bx, by, 324, 116)
      x.strokeStyle = '#E85D3D'
      x.lineWidth = 2
      x.strokeRect(bx, by, 324, 116)
      x.fillStyle = '#191410'
      x.font = '700 46px Georgia, serif'
      x.fillText(s[0], bx + 24, by + 62)
      x.fillStyle = '#8B5E34'
      x.font = '24px Georgia, serif'
      x.fillText(s[1], bx + 24, by + 102)
    })
    x.fillStyle = '#191410'
    x.font = '700 30px Georgia, serif'
    if (wrap.topBook && d.topBook) {
      x.fillText(`Top book: ${d.topBook}`, 48, 580)
      x.fillText(`Top author: ${d.topAuthor}`, 48, 626)
    }
    if (wrap.months && d.mostReadMonth) x.fillText(`Most read month: ${d.mostReadMonth}`, 48, 672)
    if (d.favoriteGenre) x.fillText(`Favourite genre: ${d.favoriteGenre}`, 48, 718)
    if (wrap.months) {
      x.fillStyle = '#8B5E34'
      x.font = '26px Georgia, serif'
      x.fillText('Books per month', 48, 800)
      const maxM = Math.max(...d.monthlyBooks.map((m) => m.n), 1)
      d.monthlyBooks.forEach((m, i) => {
        const bx = 48 + i * 58
        const bh = (m.n / maxM) * 150
        x.fillStyle = '#E85D3D'
        x.fillRect(bx, 950 - bh, 34, bh)
        x.fillStyle = '#191410'
        x.font = '20px Georgia, serif'
        x.fillText(m.m, bx, 984)
      })
    }
    if (wrap.quote) {
      x.fillStyle = '#191410'
      x.font = 'italic 28px Georgia, serif'
      // Wrap the profile quote across two lines instead of drawing a
      // hardcoded sentence.
      const words = (`"${quote}"`).split(' ')
      const lines = ['']
      for (const w of words) {
        if ((lines[lines.length - 1] + ' ' + w).trim().length > 38 && lines.length < 2) lines.push(w)
        else lines[lines.length - 1] = (lines[lines.length - 1] + ' ' + w).trim()
      }
      x.fillText(lines[0] || '', 48, 1064)
      if (lines[1]) x.fillText(lines[1], 48, 1104)
    }
    x.fillStyle = '#8B5E34'
    x.font = '22px Georgia, serif'
    x.fillText('ShelfStory · Personal Use Only', 48, 1180)
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas export failed'))), 'image/png')
  })

  const saveWrap = async () => {
    try {
      await AsyncStorage.setItem('shelfstory-wrap-2026', JSON.stringify({ savedAt: new Date().toISOString(), text: wrapText() }))
      let extra = ''
      if (downloadOnWeb('shelfstory-2026-wrap.txt', new Blob([wrapText()], { type: 'text/plain' }))) extra = ' · file downloaded'
      setSavedMsg(`✓ Wrap saved on this device${extra} · ${new Date().toLocaleDateString('en-GB')}`)
    } catch (e) {
      setSavedMsg('Could not save the wrap — try again.')
    }
  }

  const exportImage = async () => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      try {
        const png = await renderWrapPng()
        downloadOnWeb('shelfstory-2026-wrap.png', png)
        setExportMsg('✓ Wrap image downloaded as shelfstory-2026-wrap.png')
        return
      } catch (e) {
        setExportMsg('Image export failed in this browser — sharing the wrap text instead.')
      }
    }
    try {
      const uri = (FileSystem.cacheDirectory || '') + 'shelfstory-2026-wrap.txt'
      await FileSystem.writeAsStringAsync(uri, wrapText())
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri)
        setExportMsg('✓ Wrap file shared from this device')
      } else {
        await Share.share({ message: wrapText() })
        setExportMsg('✓ Wrap shared')
      }
    } catch (e) {
      try {
        await Share.share({ message: wrapText() })
        setExportMsg('✓ Wrap shared')
      } catch {
        setExportMsg('Export failed — try again.')
      }
    }
  }
  return (
    <Screen>
      <Glass c={c}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: COLORS.terra, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: 24, fontWeight: '700' }}>{initials}</Text></View>
          <View style={{ marginLeft: 14, flex: 1 }}>
            <Text style={{ fontFamily: 'Fraunces', fontSize: 24, color: c.text, fontWeight: '700' }}>{prof.name}</Text>
            <Sub c={c}>{prof.bio}</Sub>
          </View>
        </View>
        <Btn label="Edit Name & Bio" onPress={() => { setEditName(prof.name); setEditBio(prof.bio); setProfileMsg(''); setEditing(true) }} style={{ marginTop: 12 }} />
        {editing && (
          <View style={{ marginTop: 12 }}>
            <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: c.text, marginBottom: 4 }}>Name</Text>
            <TextInput value={editName} onChangeText={setEditName} placeholder="Your name" placeholderTextColor={c.muted} style={{ backgroundColor: c.inputBg, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 10, color: c.text, fontFamily: 'Inter', fontSize: 14, minHeight: 48 }} />
            <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: c.text, marginBottom: 4, marginTop: 10 }}>Bio</Text>
            <TextInput value={editBio} onChangeText={setEditBio} placeholder="Your bio" placeholderTextColor={c.muted} style={{ backgroundColor: c.inputBg, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 10, color: c.text, fontFamily: 'Inter', fontSize: 14, minHeight: 48 }} />
            <View style={{ flexDirection: 'row', marginTop: 10 }}>
              <Btn label="Save Profile" primary onPress={saveProfile} style={{ flex: 1, marginRight: 6 }} />
              <Btn label="Cancel" onPress={() => setEditing(false)} style={{ flex: 1, marginLeft: 6 }} />
            </View>
          </View>
        )}
        {profileMsg ? <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: COLORS.terra, marginTop: 8 }}>{profileMsg}</Text> : null}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 }}>
          {[[disp.booksRead, 'books read'], [disp.hours, 'hours'], [disp.streakDays, 'day streak'], [d.favoriteGenre || '—', 'favorite genre']].map(([n, l]) => (
            <View key={l} style={{ flex: 1, alignItems: 'center', paddingHorizontal: 2 }}><Text style={{ fontFamily: 'Fraunces', fontSize: 18, color: c.text, fontWeight: '700', textAlign: 'center' }}>{n}</Text><Text style={{ fontFamily: 'Inter', fontSize: 11, color: c.muted, textAlign: 'center' }}>{l}</Text></View>
          ))}
        </View>
        <Text style={{ fontFamily: 'Inter', color: c.text, marginTop: 12 }}>Annual Goal: {disp.booksRead} of {d.goalTotal} books</Text>
        <Bar c={c} value={Math.round((disp.booksRead / d.goalTotal) * 100)} style={{ marginTop: 6 }} />
        <Sub c={c} style={{ marginTop: 6 }}>Reading since Jan 2023 · Private to you. No posting, no sharing.</Sub>
      </Glass>

      <Glass c={c} style={{ marginTop: 14 }}>
        <H c={c} style={{ fontSize: 22 }}>Your 2026 in Books</H>
        {wrap.topBook && d.topBook ? <Sub c={c}>Top Book: {d.topBook} · Top Author: {d.topAuthor}</Sub> : null}
        <Sub c={c}>Total Pages {disp.pages.toLocaleString()}{wrap.months && d.mostReadMonth ? ` · Most Read Month ${d.mostReadMonth}` : ''}</Sub>
        {wrap.quote && <Text style={{ fontFamily: 'Fraunces', fontStyle: 'italic', fontSize: 16, color: c.text, marginTop: 10 }}>"{quote}"</Text>}
        {wrap.source && (
          <>
            <Text style={{ fontFamily: 'Inter', fontWeight: '700', color: c.text, marginTop: 12 }}>Reading Source</Text>
            <Sub c={c}>Free Ebook {d.sourceSplit.ebookBooks} books · Paperback {d.sourceSplit.paperbackBooks} books</Sub>
          </>
        )}
        {wrap.months && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 }}>
            {d.monthlyBooks.map((m) => (
              <View key={m.m} style={{ width: 52, padding: 6, margin: 3, borderRadius: 8, backgroundColor: m.m === maxMonth.m && m.n > 0 ? COLORS.terra : c.chip, alignItems: 'center' }}>
                <Text style={{ fontFamily: 'Inter', fontSize: 11, color: m.m === maxMonth.m && m.n > 0 ? '#fff' : c.text }}>{m.m}</Text>
                <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: m.m === maxMonth.m && m.n > 0 ? '#fff' : c.text }}>{m.n}</Text>
              </View>
            ))}
          </View>
        )}
        <View style={{ flexDirection: 'row', marginTop: 12 }}>
          <Btn label="Save My Wrap" primary onPress={saveWrap} />
          <Btn label="Export Image" onPress={exportImage} style={{ marginLeft: 8 }} />
        </View>
        <Btn label="Customize Wrap" onPress={() => setCustomizing(!customizing)} style={{ marginTop: 8 }} />
        {customizing && (
          <View style={{ marginTop: 12 }}>
            <Text style={{ fontFamily: 'Inter', fontWeight: '700', color: c.text }}>Wrap sections</Text>
            <Sub c={c}>Choose what your saved wrap includes.</Sub>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 }}>
              <Chip c={c} label="Top book & author" active={wrap.topBook} onPress={() => setWrap({ topBook: !wrap.topBook })} />
              <Chip c={c} label="Monthly chart" active={wrap.months} onPress={() => setWrap({ months: !wrap.months })} />
              <Chip c={c} label="Quote" active={wrap.quote} onPress={() => setWrap({ quote: !wrap.quote })} />
              <Chip c={c} label="Reading source" active={wrap.source} onPress={() => setWrap({ source: !wrap.source })} />
            </View>
          </View>
        )}
        {savedMsg ? <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: COLORS.terra, marginTop: 8 }}>{savedMsg}</Text> : null}
        {exportMsg ? <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: COLORS.terra, marginTop: 4 }}>{exportMsg}</Text> : null}
      </Glass>

      <Glass c={c} style={{ marginTop: 14 }}>
        <Text style={{ fontFamily: 'Inter', fontWeight: '700', fontSize: 16, color: c.text }}>Themes — pick your room</Text>
        <Sub c={c}>The whole app changes with your theme.</Sub>
        {require('./data').THEMES.map((t, i) => (
          <TouchableOpacity key={t.id} onPress={() => setTheme(t.id)} style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10, padding: 10, borderRadius: 12, borderWidth: 2, borderColor: state.theme === t.id ? COLORS.terra : c.border, backgroundColor: c.chip }}>
            <Image source={t.image} style={{ width: 48, height: 32, borderRadius: 6 }} resizeMode="cover" />
            <Text style={{ fontFamily: 'Inter', fontSize: 14, color: c.text, marginLeft: 10, flex: 1 }}>{i + 1}. {t.name}</Text>
            {state.theme === t.id && <Text style={{ color: COLORS.terra, fontWeight: '700' }}>✓ Selected</Text>}
          </TouchableOpacity>
        ))}
      </Glass>
      <Btn label="Add a Book" onPress={() => navigation.navigate('AddBook')} style={{ marginTop: 14 }} />
    </Screen>
  )
}
