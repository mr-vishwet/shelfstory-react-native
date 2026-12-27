import React, { useState, useEffect, useRef } from 'react'
import { View, Text, TextInput, ScrollView, TouchableOpacity, Image, Platform, AppState } from 'react-native'
import * as ImagePicker from 'expo-image-picker'
import * as FileSystem from 'expo-file-system'
import { useStore, pct, uid } from './store'
import { themeColors, COLORS } from './theme'
import { FETCH_RESULTS, PROFILE, TODAY_MINUTES } from './data'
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
        <Text style={{ fontFamily: 'Playfair', color: '#FFF6E9', fontSize: 9, fontWeight: '700' }} numberOfLines={3}>{cv.label}</Text>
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
  const { state, addBook } = useStore()
  const { c } = useTheme()
  const [q, setQ] = useState('')
  const [notice, setNotice] = useState('')
  const results = FETCH_RESULTS.filter((r) => !q || r.title.toLowerCase().includes(q.toLowerCase()) || r.author.toLowerCase().includes(q.toLowerCase()))
  const add = (r) => {
    if (state.books.some((b) => b.id === r.id)) { setNotice(`Already in your library — ${r.title} is on your shelf.`); return }
    const book = { ...r, pagesRead: 0, rating: null, genre: r.genre || 'Fiction', status: 'tbr', favorite: false, cover: null, tags: r.genre ? [r.genre] : [], summary: '', notes: [] }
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
      <Glass c={c} style={{ marginTop: 14 }}>
        {results.map((r) => (
          <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
            <Cover book={{ ...r, cover: r.id }} w={48} h={72} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={{ fontFamily: 'Playfair', fontSize: 16, color: c.text, fontWeight: '700' }}>{r.title}</Text>
              <Text style={{ fontFamily: 'Inter', fontSize: 13, color: c.muted }}>{r.author} · {r.pages} pages</Text>
              <View style={{ marginTop: 4 }}><SourceBadge c={c} source={r.source} /></View>
            </View>
            <Btn label="+ Add" primary onPress={() => add(r)} />
          </View>
        ))}
        {results.length === 0 && <Sub c={c}>No results — try another title, or add the book manually below.</Sub>}
      </Glass>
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
  const { addBook } = useStore()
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
    const book = { id: uid(), title: title.trim(), author: author.trim(), pages: total, pagesRead: read, rating: rating ? parseFloat(rating) : null, genre: genre || 'Fiction', source, status, favorite: status === 'favorites', cover: null, coverUri, coverUrl, tags: genre ? [genre] : [], summary: '', notes: notes ? [notes] : [], color: '#8B5E34' }
    addBook(book)
    setSaved(book)
    setError('')
    setTitle(''); setAuthor(''); setPages(''); setPagesRead(''); setRating(''); setGenre(''); setMinutes(''); setNotes(''); setCoverUri(null); setCoverUrl(null)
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
  const { state, updateBook } = useStore()
  const { c } = useTheme()
  const book = state.books.find((b) => b.id === route.params.id)
  const [note, setNote] = useState('')
  const [noteMsg, setNoteMsg] = useState('')
  const [editing, setEditing] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [editAuthor, setEditAuthor] = useState('')
  const [editPages, setEditPages] = useState('')
  const [editGenre, setEditGenre] = useState('')
  const [editSource, setEditSource] = useState('paperback')
  const [editMsg, setEditMsg] = useState('')
  if (!book) return <Screen><Glass c={c}><Sub c={c}>Book not found.</Sub></Glass></Screen>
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
            <Text style={{ fontFamily: 'Playfair', fontSize: 26, color: c.text, fontWeight: '700' }}>{book.title}</Text>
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
          {['reading', 'read', 'tbr'].map((s) => <Chip key={s} c={c} label={s === 'reading' ? 'Currently Reading' : s === 'read' ? 'Finished' : 'Want to Read'} active={book.status === s} onPress={() => updateBook(book.id, s === 'read' ? { status: s, pagesRead: book.pages } : { status: s })} />)}
        </View>
        <Btn label={book.source === 'ebook' ? 'Start Reading' : 'Log Paperback Progress'} primary onPress={() => navigation.navigate(book.source === 'ebook' ? 'Reader' : 'Reading', { id: book.id })} style={{ marginTop: 10 }} />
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
        {(book.notes || []).map((n, i) => <Text key={i} style={{ fontFamily: 'Playfair', fontStyle: 'italic', fontSize: 15, color: c.text, marginTop: 8 }}>"{n}"</Text>)}
        <TextInput value={note} onChangeText={setNote} placeholder="Add a private note..." placeholderTextColor={c.muted} style={{ backgroundColor: c.inputBg, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 10, color: c.text, marginTop: 10 }} />
        <Btn label="Add Note" onPress={() => { if (note.trim()) { updateBook(book.id, { notes: [...(book.notes || []), note.trim()] }); setNote(''); setNoteMsg('') } else { setNoteMsg('Write a note first — the field is empty.') } }} style={{ marginTop: 8 }} />
        {noteMsg ? <Text style={{ fontFamily: 'Inter', fontSize: 13, color: COLORS.terra, fontWeight: '700', marginTop: 8 }}>{noteMsg}</Text> : null}
      </Glass>
    </Screen>
  )
}

export function ReadingScreen({ route, navigation }) {
  const { state, logSession, updateBook } = useStore()
  const { c } = useTheme()
  const book = state.books.find((b) => b.id === route.params.id)
  const [pages, setPages] = useState('')
  const [minutes, setMinutes] = useState('')
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState('')
  if (!book) return <Screen><Glass c={c}><Sub c={c}>Book not found.</Sub></Glass></Screen>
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
                <Text style={{ fontFamily: 'Playfair', fontSize: 16, color: c.text, fontWeight: '700' }}>{b.title}</Text>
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
            <Text style={{ fontFamily: 'Playfair', fontSize: 20, color: c.text, fontWeight: '700' }}>{book.title}</Text>
            <Text style={{ fontFamily: 'Inter', color: c.muted }}>{pct(book)}% · {book.pagesRead} of {book.pages} pages</Text>
            <Text style={{ fontFamily: 'Inter', color: c.text, fontWeight: '700', marginTop: 4 }}>{TODAY_MINUTES} minutes today</Text>
            {book.source === 'ebook' && <Text style={{ fontFamily: 'Inter', color: c.muted, marginTop: 4 }}>Timer and progress auto-sync from the reader.</Text>}
          </View>
          <ProgressRing c={c} value={pct(book)} size={84} />
        </View>
        {book.source === 'ebook' && <Btn label="Read Now · Free Ebook" primary onPress={() => navigation.navigate('Reader', { id: book.id })} style={{ marginTop: 12 }} />}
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
          {[42, 35, 58, 20, 47, 65, 38].map((m, i) => <View key={i} style={{ flex: 1, alignItems: 'center' }}><View style={{ width: 16, height: (m / 65) * 55, backgroundColor: COLORS.terra, borderRadius: 4 }} /><Text style={{ fontSize: 9, color: c.muted, marginTop: 3 }}>{['M', 'T', 'W', 'T', 'F', 'S', 'S'][i]}</Text></View>)}
        </View>
        <Text style={{ fontFamily: 'Playfair', fontStyle: 'italic', fontSize: 15, color: c.text, marginTop: 10 }}>"Loved the Rocky chapter, so funny and smart."</Text>
      </Glass>
    </Screen>
  )
}

// Sample reader: twelve pages of original sample prose written for this
// app, in the spirit of a lone-astronaut story. This is NOT the book's
// text — the full ebook is not included — and the reader says so on screen.
const SAMPLE_PAGES = [
  'The Long Watch — a sample story\n\nMara had been awake for eleven minutes when the ship finally admitted it did not know where she was. The cabin lights came up slow, the colour of weak tea, and the console spelled out the same sentence in three languages: CREW STATUS UNKNOWN.',
  'She checked the bunks first, because that was the sensible thing to do, and found them made with the kind of neatness that only happens when nobody has slept in them for a long time. Her own bunk was the exception. The blanket was twisted, the pillow on the floor. She had clearly slept badly, and just as clearly, she had slept alone.',
  'The ship’s voice was calm in the way only machines can be calm. "Good morning, Engineer Okafor," it said. "Your heart rate is elevated. Shall I dim the lights?" Mara told it no, and then, because the silence felt rude, she told it thank you. The ship did not reply, which was probably for the best.',
  'On the bridge, the star chart showed a hole where a star ought to have been. Not a black hole — Mara knew what those looked like on a chart — but a neat, round absence, as if someone had taken a compass to the sky and drawn a circle around nothing. She stared at it until her eyes watered, then wrote in the log: Day one. The sky has a hole in it.',
  'The galley still smelled faintly of coffee, which was impossible, because the coffee machine had been broken for six weeks and Mara was the only person aboard who drank it. She opened the machine anyway. Inside, on the filter, sat a single green bean she did not recognise. She pocketed it. Evidence, she told herself. Not a souvenir.',
  'By midday she had a list. It was a short list, and she was proud of it: one, find the crew. Two, find the hole in the sky. Three, fix the coffee machine, because a person cannot do one and two properly without coffee. She taped the list to the console, where the ship could see it, and the ship said, "A sound plan, Engineer Okafor."',
  'The first clue was a sound. Somewhere below the deck, behind the water tanks, something knocked twice, waited, and knocked twice again. Mara counted to ten, and it did it once more, patient as a teacher. She pressed her palm to the cold metal and felt the knock travel up her arm like a small, polite earthquake.',
  'Behind the tanks there was a hatch she had never noticed, which was strange, because she had drawn the ship’s plans herself and knew every hatch by name. This one had no name. It had a handle, though, and the handle was warm. Mara stood there a long time with her hand on it, thinking about all the sensible reasons not to open it.',
  'She opened it. Inside, folded into the dark like a letter into an envelope, sat a small machine the size of a kettle, blinking a soft amber light. It looked up at her — she was certain it looked up at her — and said, in a voice like a kettle learning to talk, "You are awake. Good. We were worried."',
  'The little machine called itself Pip, and Pip had a story. The crew, it said, had gone below to follow a signal that came from the hole in the sky, and the hole had swallowed the signal, and then the crew, and then — Pip’s light flickered — it had tried to swallow the ship as well. "I held the door," Pip said, with enormous pride. "I am very good at doors."',
  'Mara did the arithmetic twice and got the same answer both times: to bring the crew back, she would have to fly the ship into the hole herself, with a kettle-sized machine for company and a broken coffee machine for morale. She looked at her list, crossed out item three, and wrote underneath it: "Coffee can wait." Pip blinked approvingly.',
  'She strapped in, set the course for the round absence in the sky, and told the ship to wake her if anything changed. "I will watch," Pip said from the hatch, amber light steady. Mara smiled for the first time that day. Whatever was on the other side of the hole, she would not be going through it alone.\n\n— End of sample —',
]

export function ReaderScreen({ route, navigation }) {
  const { state, updateBook } = useStore()
  const { c } = useTheme()
  const book = state.books.find((b) => b.id === route.params.id)
  const [page, setPage] = useState(1)
  const [seconds, setSeconds] = useState(0)
  const [running, setRunning] = useState(false)
  const [pausedNote, setPausedNote] = useState('')
  const totalPages = SAMPLE_PAGES.length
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
  if (!book) return <Screen><Glass c={c}><Sub c={c}>Book not found.</Sub></Glass></Screen>
  const mm = String(Math.floor(seconds / 60)).padStart(2, '0')
  const ss = String(seconds % 60).padStart(2, '0')
  const next = () => {
    if (page < totalPages) setPage(page + 1)
    const newRead = Math.min(book.pages, (book.pagesRead || 0) + 2)
    updateBook(book.id, { pagesRead: newRead, status: newRead >= book.pages ? 'read' : book.status })
  }
  return (
    <Screen>
      <BackLink c={c} label="← Close reader" onPress={() => navigation.goBack()} />
      <Glass c={c} style={{ marginTop: 12 }}>
        <H c={c} style={{ fontSize: 22 }}>{book.title}</H>
        <Sub c={c}>Sample reader · original sample text · timer {mm}:{ss} · progress auto-syncs</Sub>
      </Glass>
      <Glass c={c} style={{ marginTop: 14, minHeight: 320 }}>
        <Text style={{ fontFamily: 'Playfair', fontSize: 18, color: c.text, lineHeight: 28 }}>
          Page {page} of {totalPages}{'\n\n'}
          {SAMPLE_PAGES[page - 1]}
        </Text>
        <Text style={{ fontFamily: 'Inter', color: c.muted, marginTop: 16 }}>Reading progress: {book.pagesRead} of {book.pages} pages ({pct(book)}%)</Text>
        <Text style={{ fontFamily: 'Inter', fontSize: 12, color: c.muted, marginTop: 8 }}>Sample reader — this is original sample text written for the app, not the book’s text. The full ebook is not included.</Text>
      </Glass>
      <View style={{ flexDirection: 'row', marginTop: 14 }}>
        <Btn label="← Previous Page" onPress={() => setPage(Math.max(1, page - 1))} style={{ flex: 1, marginRight: 6 }} />
        <Btn label="Next Page →" primary onPress={next} style={{ flex: 1, marginLeft: 6 }} />
      </View>
      <Btn label={running ? `⏸ Pause Timer (${mm}:${ss})` : '▶ Start Timer'} onPress={() => { setRunning(!running); setPausedNote('') }} style={{ marginTop: 10 }} />
      {pausedNote ? <Text style={{ fontFamily: 'Inter', fontSize: 13, color: c.muted, marginTop: 8, textAlign: 'center' }}>{pausedNote}</Text> : null}
    </Screen>
  )
}
