import React, { useState, useEffect, useRef } from 'react'
import { View, Text, TextInput, ScrollView, TouchableOpacity, Image, Platform, AppState, Linking } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as ImagePicker from 'expo-image-picker'
import * as FileSystem from 'expo-file-system'
import { useStore, pct, uid, completionFor } from './store'
import { themeColors, COLORS } from './theme'
import { fetchWebBooks } from './search'
// Derived values (real data only) and feature flags; the online reader
// resolver lives in ./reader. src/search.js itself is untouched apart
// from the export of fetchWebBooks and the web-search flag gate.
import { yearSummary } from './derived'
import { flagOn } from './flags'
import { resolveSources, googleBooksViewerHtml } from './reader'
import { WebView } from 'react-native-webview'
import { Glass, H, Sub, Btn, Chip, Bar, Cover, SourceBadge, ProgressRing } from './components'
import { Screen, useTheme } from './screens'

function BackLink({ c, label, onPress }) {
  return (
    <TouchableOpacity onPress={onPress} style={{ alignSelf: 'flex-start', backgroundColor: c.cardSolid, borderWidth: 1, borderColor: c.border, borderRadius: 999, paddingVertical: 10, paddingHorizontal: 16, minHeight: 44, justifyContent: 'center' }}>
      <Text style={{ color: COLORS.terra, fontFamily: 'Inter', fontWeight: '700' }}>{label}</Text>
    </TouchableOpacity>
  )
}

function Field({ c, label, value, onChange, placeholder, keyboard = 'default', multiline }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: c.text, marginBottom: 4 }}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={c.muted} keyboardType={keyboard} multiline={multiline} style={{ backgroundColor: c.inputBg, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 10, color: c.text, fontFamily: 'Inter', fontSize: 14, minHeight: multiline ? 64 : undefined }} />
    </View>
  )
}

// Cover-finder thumbnail: a dead remote cover falls back to a plain
// title tile instead of a broken-image box (same rule as Cover).
function FinderThumb({ cv, selected, borderColor, muted, onPress }) {
  const [failed, setFailed] = useState(false)
  const [loaded, setLoaded] = useState(false)
  return (
    <TouchableOpacity onPress={onPress} style={{ width: '20%', padding: 3 }}>
      <View style={{ width: '100%', aspectRatio: 2 / 3, borderRadius: 6, overflow: 'hidden', borderWidth: selected ? 3 : 1, borderColor: selected ? COLORS.terra : borderColor, backgroundColor: COLORS.brown, padding: 3, justifyContent: 'center' }}>
        <Text style={{ fontFamily: 'Fraunces', color: '#FFF6E9', fontSize: 9, fontWeight: '700' }} numberOfLines={3}>{cv.label}</Text>
        {!failed && (
          <Image source={{ uri: cv.thumb }} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, opacity: loaded ? 1 : 0 }} resizeMode="cover" />
        )}
      </View>
      <Text style={{ fontFamily: 'Inter', fontSize: 9, color: muted, marginTop: 2 }} numberOfLines={2}>{cv.label}</Text>
    </TouchableOpacity>
  )
}

// Online cover finder: Open Library, 5 first, View More to max 10 total.
export function CoverFinder({ c, title, author, onSelect }) {
  const [covers, setCovers] = useState([])
  const [shown, setShown] = useState(5)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState(null)

  const search = async () => {
    if (!title.trim()) { setError('Enter a title first to search for covers'); return }
    setLoading(true); setError(''); setCovers([]); setShown(5); setSelected(null)
    try {
      const q = `title=${encodeURIComponent(title)}${author ? `&author=${encodeURIComponent(author)}` : ''}`
      const res = await fetch(`https://openlibrary.org/search.json?${q}&limit=20`)
      const json = await res.json()
      const seen = new Set(); const out = []
      for (const d of json.docs || []) {
        if (d.cover_i && !seen.has(d.cover_i)) { seen.add(d.cover_i); out.push({ id: d.cover_i, thumb: `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg`, full: `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg`, label: d.title }) }
        if (out.length >= 10) break
      }
      if (out.length < 5) {
        try {
          const g = await fetch(`https://www.googleapis.com/books/v1/volumes?q=intitle:${encodeURIComponent(title)}${author ? `+inauthor:${encodeURIComponent(author)}` : ''}&maxResults=10`)
          const gj = await g.json()
          for (const item of gj.items || []) {
            const link = item.volumeInfo?.imageLinks?.thumbnail?.replace('http://', 'https://')
            if (link && !out.some((o) => o.thumb === link)) out.push({ id: link, thumb: link, full: link, label: item.volumeInfo.title })
            if (out.length >= 10) break
          }
        } catch {}
      }
      if (out.length === 0) setError('No covers found online for this title')
      setCovers(out)
    } catch (e) {
      setError('Could not fetch covers, check your connection and try again')
    } finally { setLoading(false) }
  }

  return (
    <View>
      <Btn label="Find covers online" onPress={search} />
      <Sub c={c} style={{ marginTop: 6 }}>Real covers from Open Library, with Google Books as a backup.</Sub>
      {loading && <Text style={{ fontFamily: 'Inter', color: c.muted, marginTop: 8 }}>Searching for covers...</Text>}
      {error ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
          <Text style={{ fontFamily: 'Inter', color: '#c0392b', flex: 1, flexShrink: 1 }}>{error}</Text>
          <TouchableOpacity onPress={search} style={{ backgroundColor: COLORS.terra, borderRadius: 999, paddingVertical: 10, paddingHorizontal: 16, minHeight: 44, justifyContent: 'center', marginLeft: 8 }}>
            <Text style={{ fontFamily: 'Inter', color: '#fff', fontWeight: '700' }}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {covers.length > 0 && (
        <View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 }}>
            {covers.slice(0, shown).map((cv) => (
              <FinderThumb key={cv.id} cv={cv} selected={selected === cv.full} borderColor={c.border} muted={c.muted} onPress={() => { setSelected(cv.full); onSelect(cv.full) }} />
            ))}
          </View>
          {selected && <Text style={{ fontFamily: 'Inter', color: COLORS.terra, fontWeight: '700', marginTop: 6 }}>✓ Selected</Text>}
          {shown < covers.length
            ? <Btn label="View more" onPress={() => setShown(10)} style={{ marginTop: 8 }} />
            : <Text style={{ fontFamily: 'Inter', color: c.muted, marginTop: 8 }}>Showing {covers.length} covers</Text>}
        </View>
      )}
    </View>
  )
}

export function AddBookScreen({ navigation }) {
  const { state, addBook, flags } = useStore()
  const { c } = useTheme()
  const [q, setQ] = useState('')
  const [notice, setNotice] = useState('')
  // Live search: real books from Open Library / Google Books (the same
  // fetchWebBooks as the home search), debounced, 3+ characters. The
  // four hardcoded FETCH_RESULTS are gone - nothing here is invented.
  const [results, setResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [searchMsg, setSearchMsg] = useState('')
  // No source pre-selected, like the home search: the Add button stays
  // disabled until the reader picks Free Ebook or Paperback.
  const [addSource, setAddSource] = useState(null)
  const searchOnline = flagOn(flags, 'online_search_enabled')
  useEffect(() => {
    const query = q.trim()
    if (!searchOnline) { setResults([]); setSearching(false); setSearchMsg(''); return }
    if (query.length < 3) { setResults([]); setSearching(false); setSearchMsg(''); return }
    let cancelled = false
    setSearching(true); setSearchMsg('')
    const timer = setTimeout(async () => {
      try {
        const found = await fetchWebBooks(query)
        if (cancelled) return
        setResults(found.books || [])
        setSearchMsg(found.books && found.books.length > 0
          ? ''
          : found.error
            ? 'Web search failed — check your connection and try again.'
            : 'No results online — try another title, or add the book manually below.')
      } catch {
        if (!cancelled) { setResults([]); setSearchMsg('Web search failed — check your connection and try again.') }
      } finally {
        if (!cancelled) setSearching(false)
      }
    }, 500)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [q, searchOnline])
  const add = (r) => {
    if (!addSource) { setNotice('Pick Free Ebook or Paperback first, then tap + Add.'); return }
    if (state.books.some((b) => b.title.toLowerCase() === r.title.toLowerCase() && b.author.toLowerCase() === r.author.toLowerCase())) { setNotice(`Already in your library — ${r.title} is on your shelf.`); return }
    const genre = (r.genre && r.genre.length <= 30) ? r.genre : 'Fiction'
    const book = {
      id: uid(), title: r.title, author: r.author, pages: r.pages || 0, pagesRead: 0,
      rating: null, genre, source: addSource, status: 'tbr', favorite: false,
      cover: null, coverUrl: r.coverUrl || null, tags: [genre], summary: r.summary || '',
      notes: [], externalIds: {},
    }
    addBook(book)
    setNotice(`✓ ${r.title} added to your library`)
  }
  return (
    <Screen>
      <BackLink c={c} label="← Cancel" onPress={() => navigation.goBack()} />
      <Glass c={c} style={{ marginTop: 12 }}>
        <H c={c}>Add a book to your library</H>
        <Sub c={c}>Search by title or author — cover, author, summary and pages are auto-fetched.</Sub>
      </Glass>
      {notice ? (
        <Glass c={c} style={{ marginTop: 12, borderColor: COLORS.terra }}>
          <Text style={{ fontFamily: 'Inter', fontWeight: '700', color: COLORS.terra }}>{notice}</Text>
          <Btn label="View in Library" primary onPress={() => navigation.navigate('Tabs', { screen: 'Library' })} style={{ marginTop: 10 }} />
        </Glass>
      ) : null}
      <TextInput value={q} onChangeText={setQ} placeholder="Search by title or author..." placeholderTextColor={c.muted} style={{ backgroundColor: c.inputBg, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 12, color: c.text, fontFamily: 'Inter', fontSize: 15, marginTop: 14, minHeight: 48 }} />
      {!searchOnline && (
        <Glass c={c} style={{ marginTop: 14 }}>
          <Sub c={c}>Web search is turned off right now — add the book manually below instead.</Sub>
        </Glass>
      )}
      {searchOnline && (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 14 }}>
            <Chip c={c} label="Add as Free Ebook" active={addSource === 'ebook'} onPress={() => setAddSource('ebook')} />
            <Chip c={c} label="Add as Paperback" active={addSource === 'paperback'} onPress={() => setAddSource('paperback')} />
          </View>
          {searching && <Text style={{ fontFamily: 'Inter', color: c.muted, marginTop: 10 }}>Searching the web…</Text>}
          {searchMsg ? <Text style={{ fontFamily: 'Inter', color: c.muted, marginTop: 10 }}>{searchMsg}</Text> : null}
          <Glass c={c} style={{ marginTop: 14 }}>
            {results.map((r) => (
              <View key={`${r.title}|${r.author}`} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                <Cover book={{ ...r, cover: null, coverUrl: r.coverUrl || null, color: '#8B5E34' }} w={48} h={72} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={{ fontFamily: 'Fraunces', fontSize: 16, color: c.text, fontWeight: '700' }}>{r.title}</Text>
                  <Text style={{ fontFamily: 'Inter', fontSize: 13, color: c.muted }}>{r.author}{r.pages ? ` · ${r.pages} pages` : ''}</Text>
                </View>
                <Btn label="+ Add" primary onPress={() => add(r)} />
              </View>
            ))}
            {results.length === 0 && !searching && !searchMsg && <Sub c={c}>Type at least 3 characters to search the web — cover, author, summary and pages are auto-fetched.</Sub>}
          </Glass>
        </>
      )}
      <Glass c={c} style={{ marginTop: 14, alignItems: 'center' }}>
        <Text style={{ fontFamily: 'Inter', fontWeight: '700', color: c.text }}>Add a book yourself</Text>
        <Sub c={c}>No search, no auto-fetch — just type it in.</Sub>
        <Btn label="Manual Entry" primary onPress={() => navigation.navigate('ManualEntry')} style={{ marginTop: 10 }} />
      </Glass>
      <Sub c={c} style={{ marginTop: 12 }}>Saved only to your personal library. No sharing, no social.</Sub>
    </Screen>
  )
}

export function ManualEntryScreen({ navigation }) {
  const { addBook, logSession } = useStore()
  const { c } = useTheme()
  const [title, setTitle] = useState('')
  const [author, setAuthor] = useState('')
  const [pages, setPages] = useState('')
  const [pagesRead, setPagesRead] = useState('')
  const [status, setStatus] = useState('tbr')
  const [rating, setRating] = useState('')
  const [genre, setGenre] = useState('')
  const [source, setSource] = useState('paperback')
  const [started, setStarted] = useState('')
  const [finished, setFinished] = useState('')
  const [minutes, setMinutes] = useState('')
  const [notes, setNotes] = useState('')
  const [coverUri, setCoverUri] = useState(null)
  const [coverUrl, setCoverUrl] = useState(null)
  const [coverMsg, setCoverMsg] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(null)

  const pickCover = async () => {
    setCoverMsg('')
    // Native permission flow: ask first, and explain a denial instead of
    // opening a picker that can never return. On Android 13+ this is the
    // photo-picker permission; on older Android it is storage access.
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync()
    if (perm.status !== 'granted') {
      setCoverMsg('Photo access is off — allow it in your phone Settings to pick a cover, or use Find covers online below.')
      return
    }
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 })
    if (r.canceled || !r.assets?.[0]?.uri) return
    let uri = r.assets[0].uri
    // The picker returns a cache URI the OS may purge. On native, copy
    // the image into the app's own documents folder so the cover survives
    // app restarts and cache cleanups; on web the URI is used as-is.
    if (Platform.OS !== 'web') {
      try {
        const dir = (FileSystem.documentDirectory || '') + 'covers/'
        await FileSystem.makeDirectoryAsync(dir, { intermediates: true })
        const dest = dir + uid() + '.jpg'
        await FileSystem.copyAsync({ from: uri, to: dest })
        uri = dest
      } catch (e) {
        // Copy failed: keep the picker URI rather than losing the cover.
        setCoverMsg('Cover picked, but it could not be copied into the app — it may disappear later.')
      }
    }
    setCoverUri(uri); setCoverUrl(null)
  }

  const save = () => {
    if (!title.trim()) return setError('Title is required')
    if (!author.trim()) return setError('Author is required')
    const total = parseInt(pages || '0', 10) || 0
    const read = parseInt(pagesRead || '0', 10) || 0
    if (read > total && total > 0) return setError('Pages Read cannot be more than Total Pages')
    if (finished && started && finished < started) return setError('Date Finished cannot be before Date Started')
    const mins = parseInt(minutes || '0', 10) || 0
    // The dates and minutes the form collects are saved on the book and
    // synced to Supabase (books.date_started / date_finished /
    // minutes_read / external_ids) instead of being dropped. Minutes the
    // reader already spent on this book become one logged session, so
    // they count in the week stats and in the reading-speed measurement
    // instead of living only on the book row.
    const book = { id: uid(), title: title.trim(), author: author.trim(), pages: total, pagesRead: read, rating: rating ? parseFloat(rating) : null, genre: genre || 'Fiction', source, status, favorite: status === 'favorites', cover: null, coverUri, coverUrl, tags: genre ? [genre] : [], summary: '', notes: notes ? [notes] : [], color: '#8B5E34', dateStarted: started || null, dateFinished: finished || null, minutesRead: mins, externalIds: {} }
    addBook(book)
    if (mins > 0) logSession(book.id, 0, mins, started || undefined)
    setSaved(book)
    setError('')
    setTitle(''); setAuthor(''); setPages(''); setPagesRead(''); setRating(''); setGenre(''); setStarted(''); setFinished(''); setMinutes(''); setNotes(''); setCoverUri(null); setCoverUrl(null)
  }

  return (
    <Screen>
      <BackLink c={c} label="← Back" onPress={() => navigation.goBack()} />
      <Glass c={c} style={{ marginTop: 12 }}>
        <H c={c}>Manual Entry</H>
        <Sub c={c}>Add a book directly, by hand. No auto-fetch, no search — just type it in and it joins your library.</Sub>
      </Glass>
      {saved && (
        <Glass c={c} style={{ marginTop: 12, borderColor: COLORS.terra }}>
          <Text style={{ fontFamily: 'Inter', fontWeight: '700', color: COLORS.terra }}>✓ {saved.title} added to your library</Text>
          <View style={{ flexDirection: 'row', marginTop: 10 }}>
            <Btn label="View in Library" primary onPress={() => navigation.navigate('Tabs', { screen: 'Library' })} />
            <Btn label="Add another book" onPress={() => setSaved(null)} style={{ marginLeft: 8 }} />
          </View>
        </Glass>
      )}
      <Glass c={c} style={{ marginTop: 14 }}>
        <Text style={{ fontFamily: 'Inter', fontWeight: '700', fontSize: 16, color: c.text, marginBottom: 10 }}>Book details</Text>
        <Field c={c} label="Title *" value={title} onChange={setTitle} placeholder="Book title" />
        <Field c={c} label="Author *" value={author} onChange={setAuthor} placeholder="Author name" />
        <Field c={c} label="Total Pages" value={pages} onChange={setPages} placeholder="e.g. 320" keyboard="numeric" />
        <Field c={c} label="Pages Read" value={pagesRead} onChange={setPagesRead} placeholder="e.g. 0" keyboard="numeric" />
        <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: c.text, marginBottom: 4 }}>Status</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12 }}>
          {['reading', 'read', 'tbr', 'favorites'].map((s) => <Chip key={s} c={c} label={s === 'reading' ? 'Currently Reading' : s === 'read' ? 'Read' : s === 'tbr' ? 'TBR' : 'Favorites'} active={status === s} onPress={() => setStatus(s)} />)}
        </View>
        <Field c={c} label="Rating (1–5)" value={rating} onChange={setRating} placeholder="e.g. 4.5" keyboard="decimal-pad" />
        <Field c={c} label="Genre" value={genre} onChange={setGenre} placeholder="e.g. Fiction" />
        <Field c={c} label="Date Started (YYYY-MM-DD)" value={started} onChange={setStarted} placeholder="2026-12-27" />
        <Field c={c} label="Date Finished (YYYY-MM-DD)" value={finished} onChange={setFinished} placeholder="Leave blank if still reading" />
        <Field c={c} label="Minutes Read" value={minutes} onChange={setMinutes} placeholder="e.g. 45" keyboard="numeric" />
        <Field c={c} label="Notes — Private" value={notes} onChange={setNotes} placeholder="A private note about this book..." multiline />
        <Text style={{ fontFamily: 'Inter', fontSize: 12, color: c.muted, marginBottom: 12 }}>Only you can see these notes.</Text>
        {error ? <Text style={{ fontFamily: 'Inter', color: '#c0392b', marginBottom: 10 }}>{error}</Text> : null}
        <Btn label="Add to Library" primary onPress={save} />
      </Glass>
      <Glass c={c} style={{ marginTop: 14 }}>
        <Text style={{ fontFamily: 'Inter', fontWeight: '700', fontSize: 16, color: c.text, marginBottom: 10 }}>Reading Source</Text>
        {[{ id: 'ebook', t: 'Free Ebook', d: 'Auto-fetches cover, author, summary and pages, and opens to read in the app with timer and progress auto-sync.' }, { id: 'paperback', t: 'Paperback', d: 'Manual update only. Log pages and minutes by hand — no fake ebook link.' }].map((s) => (
          <TouchableOpacity key={s.id} onPress={() => setSource(s.id)} style={{ padding: 12, borderRadius: 12, borderWidth: 2, borderColor: source === s.id ? COLORS.terra : c.border, marginBottom: 8 }}>
            <Text style={{ fontFamily: 'Inter', fontWeight: '700', color: c.text }}>{s.t}{source === s.id ? ' ✓' : ''}</Text>
            <Text style={{ fontFamily: 'Inter', fontSize: 13, color: c.muted, marginTop: 4 }}>{s.d}</Text>
          </TouchableOpacity>
        ))}
      </Glass>
      <Glass c={c} style={{ marginTop: 14 }}>
        <Text style={{ fontFamily: 'Inter', fontWeight: '700', fontSize: 16, color: c.text, marginBottom: 10 }}>Cover (optional)</Text>
        {coverUri || coverUrl ? <Image source={{ uri: coverUri || coverUrl }} style={{ width: 96, height: 144, borderRadius: 8, marginBottom: 10 }} resizeMode="cover" /> : <Sub c={c}>No cover yet — without one, your book gets a plain title and author cover in the app's colours, never a fake book cover.</Sub>}
        <Btn label="Choose a cover image" onPress={pickCover} style={{ marginTop: 8 }} />
        {coverMsg ? <Text style={{ fontFamily: 'Inter', fontSize: 13, color: c.muted, marginTop: 8 }}>{coverMsg}</Text> : null}
        <View style={{ marginTop: 12 }}><CoverFinder c={c} title={title} author={author} onSelect={(url) => { setCoverUrl(url); setCoverUri(null) }} /></View>
      </Glass>
    </Screen>
  )
}

export function DetailScreen({ route, navigation }) {
  const { state, updateBook, flags } = useStore()
  const { c } = useTheme()
  const book = state.books.find((b) => b.id === route.params.id)
  const [note, setNote] = useState('')
  const [noteMsg, setNoteMsg] = useState('')
  const [statusMsg, setStatusMsg] = useState('')
  const [editing, setEditing] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [editAuthor, setEditAuthor] = useState('')
  const [editPages, setEditPages] = useState('')
  const [editGenre, setEditGenre] = useState('')
  const [editSource, setEditSource] = useState('paperback')
  const [editMsg, setEditMsg] = useState('')
  if (!book) return <Screen><Glass c={c}><Sub c={c}>Book not found.</Sub></Glass></Screen>
  // "Finished" goes through the same honest-completion check as
  // logSession: pages done but genuine reading time short means the
  // book is NOT finished yet, and the screen says how much genuine
  // reading is still needed.
  const markStatus = (s) => {
    if (s === 'read') {
      const check = completionFor(book, state)
      if (check.complete) { updateBook(book.id, { status: 'read', pagesRead: book.pages }); setStatusMsg('') }
      else setStatusMsg(`Not finished yet — ${check.reason}`)
    } else {
      updateBook(book.id, { status: s })
      setStatusMsg('')
    }
  }
  // The online reader is behind the reader_enabled flag; when it is off,
  // even an ebook opens the reading timer instead.
  const readerOn = flagOn(flags, 'reader_enabled')
  const startTarget = book.source === 'ebook' && readerOn ? 'Reader' : 'Reading'
  const startLabel = book.source === 'ebook' ? (readerOn ? 'Start Reading' : 'Log Reading Progress') : 'Log Paperback Progress'
  const startEdit = () => {
    setEditTitle(book.title); setEditAuthor(book.author); setEditPages(String(book.pages || ''))
    setEditGenre(book.genre || ''); setEditSource(book.source); setEditMsg(''); setEditing(true)
  }
  const saveDetails = () => {
    if (!editTitle.trim()) { setEditMsg('Title is required'); return }
    const total = parseInt(editPages || '0', 10) || 0
    if (total <= 0) { setEditMsg('Total pages must be more than 0'); return }
    updateBook(book.id, { title: editTitle.trim(), author: editAuthor.trim(), pages: total, genre: editGenre.trim() || book.genre, source: editSource, pagesRead: Math.min(book.pagesRead || 0, total) })
    setEditing(false)
    setEditMsg('✓ Details saved')
  }
  return (
    <Screen>
      <BackLink c={c} label="← Back" onPress={() => navigation.goBack()} />
      <Glass c={c} style={{ marginTop: 12 }}>
        <View style={{ flexDirection: 'row' }}>
          <Cover book={book} w={120} h={180} />
          <View style={{ flex: 1, marginLeft: 16 }}>
            <Text style={{ fontFamily: 'Fraunces', fontSize: 26, color: c.text, fontWeight: '700' }}>{book.title}</Text>
            <Text style={{ fontFamily: 'Inter', fontSize: 15, color: c.muted, marginTop: 4 }}>by {book.author}</Text>
            <Text style={{ fontFamily: 'Inter', fontSize: 15, color: c.text, marginTop: 6 }}>{book.rating ? `${book.rating} ★` : 'No rating yet'}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 }}>{(book.tags || []).map((t) => <Chip key={t} c={c} label={t} active={false} />)}</View>
          </View>
        </View>
      </Glass>
      <Glass c={c} style={{ marginTop: 14 }}>
        <Sub c={c}>{book.summary}</Sub>
        <Bar c={c} value={pct(book)} style={{ marginTop: 12 }} />
        <Text style={{ fontFamily: 'Inter', fontWeight: '700', color: c.text, marginTop: 8 }}>{pct(book)}% · {book.pagesRead} of {book.pages} pages · {book.pages - (book.pagesRead || 0)} to go</Text>
        <View style={{ marginTop: 10 }}><SourceBadge c={c} source={book.source} /></View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 12 }}>
          {['reading', 'read', 'tbr'].map((s) => <Chip key={s} c={c} label={s === 'reading' ? 'Currently Reading' : s === 'read' ? 'Finished' : 'Want to Read'} active={book.status === s} onPress={() => markStatus(s)} />)}
        </View>
        {statusMsg ? <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: COLORS.terra, marginTop: 8 }}>{statusMsg}</Text> : null}
        <Btn label={startLabel} primary onPress={() => navigation.navigate(startTarget, { id: book.id })} style={{ marginTop: 10 }} />
        {book.source === 'ebook' && !readerOn ? <Sub c={c} style={{ marginTop: 8 }}>The in-app reader is turned off right now — progress can still be logged by hand.</Sub> : null}
        <Btn label="Edit Details" onPress={startEdit} style={{ marginTop: 8 }} />
        {editMsg ? <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: COLORS.terra, marginTop: 8 }}>{editMsg}</Text> : null}
        {editing && (
          <View style={{ marginTop: 12, borderTopWidth: 1, borderTopColor: c.border, paddingTop: 12 }}>
            <Text style={{ fontFamily: 'Inter', fontWeight: '700', fontSize: 16, color: c.text, marginBottom: 10 }}>Edit Details</Text>
            <Field c={c} label="Title" value={editTitle} onChange={setEditTitle} placeholder="Book title" />
            <Field c={c} label="Author" value={editAuthor} onChange={setEditAuthor} placeholder="Author name" />
            <Field c={c} label="Total Pages" value={editPages} onChange={setEditPages} placeholder="Total pages" keyboard="numeric" />
            <Field c={c} label="Genre" value={editGenre} onChange={setEditGenre} placeholder="Genre" />
            <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: c.text, marginBottom: 4 }}>Reading Source</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12 }}>
              <Chip c={c} label="Free Ebook" active={editSource === 'ebook'} onPress={() => setEditSource('ebook')} />
              <Chip c={c} label="Paperback" active={editSource === 'paperback'} onPress={() => setEditSource('paperback')} />
            </View>
            <View style={{ flexDirection: 'row' }}>
              <Btn label="Save Details" primary onPress={saveDetails} style={{ flex: 1, marginRight: 6 }} />
              <Btn label="Cancel" onPress={() => setEditing(false)} style={{ flex: 1, marginLeft: 6 }} />
            </View>
          </View>
        )}
      </Glass>
      <Glass c={c} style={{ marginTop: 14 }}>
        <Text style={{ fontFamily: 'Inter', fontWeight: '700', fontSize: 16, color: c.text }}>Your Notes — Private</Text>
        <Sub c={c}>Only you can see these notes.</Sub>
        {(book.notes || []).map((n, i) => <Text key={i} style={{ fontFamily: 'Fraunces', fontStyle: 'italic', fontSize: 15, color: c.text, marginTop: 8 }}>"{n}"</Text>)}
        <TextInput value={note} onChangeText={setNote} placeholder="Add a private note..." placeholderTextColor={c.muted} style={{ backgroundColor: c.inputBg, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 10, color: c.text, marginTop: 10 }} />
        <Btn label="Add Note" onPress={() => { if (note.trim()) { updateBook(book.id, { notes: [...(book.notes || []), note.trim()] }); setNote(''); setNoteMsg('') } else { setNoteMsg('Write a note first — the field is empty.') } }} style={{ marginTop: 8 }} />
        {noteMsg ? <Text style={{ fontFamily: 'Inter', fontSize: 13, color: COLORS.terra, fontWeight: '700', marginTop: 8 }}>{noteMsg}</Text> : null}
      </Glass>
    </Screen>
  )
}

export function ReadingScreen({ route, navigation }) {
  const { state, logSession, updateBook, flags } = useStore()
  const { c } = useTheme()
  const book = state.books.find((b) => b.id === route.params.id)
  const [pages, setPages] = useState('')
  const [minutes, setMinutes] = useState('')
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState('')
  if (!book) return <Screen><Glass c={c}><Sub c={c}>Book not found.</Sub></Glass></Screen>
  // Today / this week come from the real reading logs (src/derived.js),
  // never the hardcoded [42, 35, 58, 20, 47, 65, 38] week.
  // weekMinutes is [{ m: 'Mon', n: minutes }, ...] for Mon-Sun.
  const d = yearSummary(state)
  const weekMax = Math.max(...d.weekMinutes.map((x) => x.n), 1)
  const reading = state.books.filter((b) => b.status === 'reading')
  const others = reading.filter((b) => b.id !== book.id)
  const save = () => {
    const p = parseInt(pages || '0', 10) || 0
    const m = parseInt(minutes || '0', 10) || 0
    if (p <= 0 && m <= 0) { setSaveError('Log something — enter pages read or minutes spent.'); return }
    logSession(book.id, p, m, date || undefined); setSaved(true); setSaveError(''); setPages(''); setMinutes('')
  }
  return (
    <Screen>
      <BackLink c={c} label="← Back" onPress={() => navigation.goBack()} />
      <Glass c={c} style={{ marginTop: 12 }}>
        <H c={c}>Currently Reading</H>
        <Sub c={c}>Log a session, or open the Free Ebook reader.</Sub>
      </Glass>
      {others.length > 0 && (
        <Glass c={c} style={{ marginTop: 14 }}>
          {others.map((b) => (
            <View key={b.id} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
              <Cover book={b} w={48} h={72} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={{ fontFamily: 'Fraunces', fontSize: 16, color: c.text, fontWeight: '700' }}>{b.title}</Text>
                <Text style={{ fontFamily: 'Inter', fontSize: 13, color: c.muted }}>{pct(b)}% · {b.pagesRead} of {b.pages}</Text>
              </View>
              <Btn label="Open" onPress={() => navigation.navigate('Detail', { id: b.id })} />
            </View>
          ))}
        </Glass>
      )}
      <Glass c={c} style={{ marginTop: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Cover book={book} w={64} h={96} />
          <View style={{ flex: 1, marginLeft: 12, marginRight: 10, flexShrink: 1 }}>
            <Text style={{ fontFamily: 'Fraunces', fontSize: 20, color: c.text, fontWeight: '700' }}>{book.title}</Text>
            <Text style={{ fontFamily: 'Inter', color: c.muted }}>{pct(book)}% · {book.pagesRead} of {book.pages} pages</Text>
            <Text style={{ fontFamily: 'Inter', color: c.text, fontWeight: '700', marginTop: 4 }}>{d.todayMinutes} minutes today</Text>
            {book.source === 'ebook' && <Text style={{ fontFamily: 'Inter', color: c.muted, marginTop: 4 }}>Timer and progress auto-sync from the reader.</Text>}
          </View>
          <ProgressRing c={c} value={pct(book)} size={84} />
        </View>
        {book.source === 'ebook' && flagOn(flags, 'reader_enabled') && <Btn label="Read Now · Free Ebook" primary onPress={() => navigation.navigate('Reader', { id: book.id })} style={{ marginTop: 12 }} />}
        <Text style={{ fontFamily: 'Inter', fontWeight: '700', color: c.text, marginTop: 14 }}>Log Reading Session</Text>
        <Sub c={c}>{book.source === 'ebook' ? 'Free Ebook — auto' : 'Paperback — manual'} · log pages and minutes by hand.</Sub>
        <Field c={c} label="Date" value={date} onChange={setDate} placeholder="YYYY-MM-DD" />
        <Field c={c} label="Pages Read" value={pages} onChange={setPages} placeholder="e.g. 28" keyboard="numeric" />
        <Field c={c} label="Minutes Spent" value={minutes} onChange={setMinutes} placeholder="e.g. 45" keyboard="numeric" />
        {saveError ? <Text style={{ fontFamily: 'Inter', color: '#c0392b', marginBottom: 8 }}>{saveError}</Text> : null}
        {saved && <Text style={{ fontFamily: 'Inter', color: COLORS.terra, fontWeight: '700', marginBottom: 8 }}>✓ Session saved — progress updated.</Text>}
        <Btn label="Save Session" primary onPress={save} />
      </Glass>
      <Glass c={c} style={{ marginTop: 14 }}>
        <Text style={{ fontFamily: 'Inter', fontWeight: '700', color: c.text }}>This week</Text>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 80, marginTop: 10 }}>
          {d.weekMinutes.map((day, i) => <View key={i} style={{ flex: 1, alignItems: 'center' }}><View style={{ width: 16, height: (day.n / weekMax) * 55, backgroundColor: COLORS.terra, borderRadius: 4 }} /><Text style={{ fontSize: 9, color: c.muted, marginTop: 3 }}>{['M', 'T', 'W', 'T', 'F', 'S', 'S'][i]}</Text></View>)}
        </View>
        {(book.notes || [])[0] ? (
          <Text style={{ fontFamily: 'Fraunces', fontStyle: 'italic', fontSize: 15, color: c.text, marginTop: 10 }}>“{(book.notes || [])[0]}”</Text>
        ) : (
          <Text style={{ fontFamily: 'Inter', fontSize: 13, color: c.muted, marginTop: 10 }}>No notes on this book yet — add one from the book’s detail page.</Text>
        )}
      </Glass>
    </Screen>
  )
}

// Online reader (V1): NO downloads, NO saved files. The reader opens
// the book's own ONLINE copy inside the app (WebView) - archive.org's
// full book, the Google Books embedded viewer, or the Open Library read
// view (see src/reader.js). Only the READING PROGRESS is saved to
// Supabase: pages_read on the book and the reading sessions. The old
// sample reader (12 pages of invented prose) is gone: it was not the
// book's text, and its "Next Page" button added pages and marked books
// read without any real reading.
// Online reader (V1): NO downloads, NO saved files. The reader opens
// the book's own ONLINE copy inside the app (WebView) - one tab per
// trusted free library that has the book (see src/reader.js: verified
// archive.org full text, Project Gutenberg, Google Books viewer,
// Open Library page - legal sources only). Tapping a tab swaps the
// WebView to that source; the last-used tab is remembered per book.
// An EPUB copy cannot render in a WebView, so it opens in the browser
// instead - the UI says so honestly, never an empty frame. Only the
// READING PROGRESS is saved to Supabase: pages_read on the book and the
// reading sessions. The old sample reader (12 pages of invented prose)
// is gone: it was not the book's text, and its "Next Page" button added
// pages and marked books read without any real reading.
export function ReaderScreen({ route, navigation }) {
  const { state, updateBook, logSession } = useStore()
  const { c } = useTheme()
  const book = state.books.find((b) => b.id === route.params.id)
  const [sources, setSources] = useState(null) // null = still resolving
  const [activeId, setActiveId] = useState(null)
  const [webError, setWebError] = useState('')
  const [seconds, setSeconds] = useState(0)
  const [running, setRunning] = useState(false)
  const [pausedNote, setPausedNote] = useState('')
  const [pagesInput, setPagesInput] = useState('')
  const [savedMsg, setSavedMsg] = useState('')
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [running])
  // A phone timer must not count phantom minutes: when the app leaves the
  // foreground (home button, lock, incoming call) the timer pauses itself.
  // It stays paused when you come back — tap Start Timer to resume.
  const runningRef = useRef(running)
  runningRef.current = running
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active' && runningRef.current) {
        setRunning(false)
        setPausedNote('Timer paused — the app went to the background.')
      }
    })
    return () => sub.remove()
  }, [])
  const bookId = book?.id
  const lastSourceKey = bookId ? `shelfstory-reader-source-${bookId}` : null
  useEffect(() => {
    if (!book) return
    let cancelled = false
    setSources(null); setActiveId(null)
    resolveSources(book).then(async (list) => {
      if (cancelled) return
      setSources(list)
      if (list.length > 0) {
        // Merge all the resolved ids and save them on the book once so
        // the lookup runs once per book (externalIds syncs to Supabase
        // via updateBook).
        const merged = list.reduce((acc, src) => ({ ...acc, ...(src.externalIds || {}) }), { ...(book.externalIds || {}) })
        if (JSON.stringify(merged) !== JSON.stringify(book.externalIds || {})) {
          updateBook(bookId, { externalIds: merged })
        }
        // Prefer the tab the user used last for this book.
        let preferred = null
        try { preferred = await AsyncStorage.getItem(lastSourceKey) } catch { /* storage unavailable */ }
        if (cancelled) return
        setActiveId(list.some((src) => src.id === preferred) ? preferred : list[0].id)
      }
    }).catch(() => {
      if (cancelled) return
      setSources([])
    })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId])
  const pickSource = (id) => {
    setActiveId(id)
    setWebError('')
    if (lastSourceKey) AsyncStorage.setItem(lastSourceKey, id).catch(() => {})
  }
  if (!book) return <Screen><Glass c={c}><Sub c={c}>Book not found.</Sub></Glass></Screen>
  const mm = String(Math.floor(seconds / 60)).padStart(2, '0')
  const ss = String(seconds % 60).padStart(2, '0')
  // Save progress: pages read this session (from the input) plus the
  // minutes the timer actually ran. logSession adds the pages to
  // pagesRead and applies the honest-completion rule - a book is only
  // marked read when all pages are read AND the logged minutes match
  // the measured reading speed. Closing the reader saves whatever is
  // banked (at least 1 minute or some pages); under a minute of timer
  // time is not banked.
  const saveProgress = (quiet) => {
    const p = parseInt(pagesInput || '0', 10) || 0
    const m = Math.floor(seconds / 60)
    if (p <= 0 && m <= 0) {
      if (!quiet) setSavedMsg('Nothing to save yet — read in the viewer first, or enter pages read this session.')
      return
    }
    logSession(book.id, p, m)
    setSeconds(0); setPagesInput('')
    if (!quiet) setSavedMsg(`✓ Progress saved — ${p} pages, ${m} minutes.`)
  }
  const close = () => { saveProgress(true); navigation.goBack() }
  const active = (sources || []).find((src) => src.id === activeId) || null
  const resolving = sources === null
  return (
    <Screen>
      <BackLink c={c} label="← Close reader" onPress={close} />
      <Glass c={c} style={{ marginTop: 12 }}>
        <H c={c} style={{ fontSize: 22 }}>{book.title}</H>
        <Sub c={c}>Online reader · {active ? active.label : 'finding the book’s free copies…'} · timer {mm}:{ss}</Sub>
      </Glass>
      {resolving && (
        <Glass c={c} style={{ marginTop: 14 }}>
          <Sub c={c}>Looking up the book’s free copies on the trusted free libraries…</Sub>
        </Glass>
      )}
      {!resolving && sources.length === 0 && (
        <Glass c={c} style={{ marginTop: 14 }}>
          <Text style={{ fontFamily: 'Inter', fontSize: 14, color: c.text, lineHeight: 20 }}>We couldn’t find a free version of this book on the trusted free libraries.</Text>
          <Text style={{ fontFamily: 'Inter', fontSize: 13, color: c.muted, lineHeight: 19, marginTop: 6 }}>ShelfStory does not download books. You can still read it elsewhere and log your place by hand.</Text>
          <Btn label="Log Progress by Hand" onPress={() => navigation.navigate('Reading', { id: book.id })} style={{ marginTop: 10 }} />
        </Glass>
      )}
      {!resolving && sources.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 14 }} contentContainerStyle={{ alignItems: 'center' }}>
          {sources.map((src) => (
            <Chip key={src.id} c={c} label={src.tabLabel} active={src.id === activeId} onPress={() => pickSource(src.id)} />
          ))}
        </ScrollView>
      )}
      {active && !(active.id === 'gutenberg' && active.format === 'epub') && (
        <View style={{ marginTop: 14, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: c.border }}>
          {active.id === 'google-books' ? (
            <WebView source={{ html: googleBooksViewerHtml(active.identifier) }} style={{ height: 460 }} onError={() => setWebError('The Google Books viewer could not be loaded — check your connection.')} />
          ) : (
            <WebView source={{ uri: active.url }} style={{ height: 460 }} onError={() => setWebError('The online reader could not be loaded — check your connection.')} />
          )}
        </View>
      )}
      {active && active.id === 'gutenberg' && active.format === 'epub' && (
        <Glass c={c} style={{ marginTop: 14 }}>
          <Text style={{ fontFamily: 'Inter', fontSize: 14, fontWeight: '700', color: c.text, lineHeight: 20 }}>This copy is an EPUB file.</Text>
          <Text style={{ fontFamily: 'Inter', fontSize: 13, color: c.muted, lineHeight: 19, marginTop: 6 }}>EPUBs can’t be read inside the app, so this one opens in your browser. No file is downloaded or saved by ShelfStory.</Text>
          <Btn label="Open the EPUB in Your Browser" onPress={() => Linking.openURL(active.url)} style={{ marginTop: 10 }} />
        </Glass>
      )}
      {active?.id === 'google-books' && active.previewOnly ? (
        <Text style={{ fontFamily: 'Inter', fontSize: 13, color: COLORS.terra, fontWeight: '700', marginTop: 10 }}>
          This is a Google Books preview, not the full book — only part of it is readable online.
        </Text>
      ) : null}
      {webError ? <Text style={{ fontFamily: 'Inter', fontSize: 13, color: '#c0392b', marginTop: 10 }}>{webError}</Text> : null}
      {active && (
        <Glass c={c} style={{ marginTop: 14 }}>
          <Text style={{ fontFamily: 'Inter', fontWeight: '700', color: c.text }}>Reading progress: {book.pagesRead} of {book.pages} pages ({pct(book)}%)</Text>
          <View style={{ marginTop: 10 }}>
            <Field c={c} label="Pages read this session" value={pagesInput} onChange={setPagesInput} placeholder="e.g. 12" keyboard="numeric" />
          </View>
          <Btn label={running ? `⏸ Pause Timer (${mm}:${ss})` : '▶ Start Timer'} onPress={() => { setRunning(!running); setPausedNote('') }} style={{ marginTop: 10 }} />
          {pausedNote ? <Text style={{ fontFamily: 'Inter', fontSize: 13, color: c.muted, marginTop: 8, textAlign: 'center' }}>{pausedNote}</Text> : null}
          <Btn label="Save Progress" primary onPress={() => saveProgress(false)} style={{ marginTop: 10 }} />
          {savedMsg ? <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: COLORS.terra, marginTop: 8 }}>{savedMsg}</Text> : null}
          <Sub c={c} style={{ marginTop: 8 }}>Progress saves to your library and syncs to Supabase. A book only counts as finished when all pages are read AND the logged reading time matches your real reading speed — fast page-turns alone do not finish it.</Sub>
        </Glass>
      )}
    </Screen>
  )
}
