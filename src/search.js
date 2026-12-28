import React, { useEffect, useRef, useState } from 'react'
import { View, Text, TextInput, TouchableOpacity, Image, BackHandler } from 'react-native'
import { useIsFocused } from '@react-navigation/native'
import { useStore, uid } from './store'
import { flagOn } from './flags'
import { themeFor, themeColors, COLORS } from './theme'
import { Glass, BookRow, Btn, Chip } from './components'

// Global search, shared by Home and My Library. TWO sections, always:
//   (1) "In your library" — the personal library only (title, author,
//       genre, tags, summary, private notes).
//   (2) "From the web" — real books fetched live from Open Library
//       (Google Books as backup), labelled with their source, never
//       invented. When the query is an author name, section (2) is the
//       "More from this author" row. A query with zero library matches
//       (e.g. "Robin") still shows real books below — never a dead end.
const clean = (s) => (s || '').trim().toLowerCase()

function olBook(d, fallbackAuthor) {
  return {
    title: d.title,
    author: (d.author_name && d.author_name[0]) || fallbackAuthor || 'Unknown author',
    pages: d.number_of_pages_median || null,
    // cover_edition_key is the edition the cover came from — the key the
    // Edition record lookup uses when the search gives no page count.
    editionKey: d.cover_edition_key || null,
    coverUrl: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : null,
    firstYear: d.first_publish_year || null,
    genre: (d.subject && d.subject[0]) || null,
    summary: '',
  }
}

// Open Library search almost never returns a page count, so a web-added
// book would start at 0 pages. One Edition record usually has the exact
// count; this fetches it lazily (only when the Add chooser opens) and
// returns null when the edition has none — the chooser then lets the
// reader type the pages instead.
async function fetchEditionPages(editionKey) {
  if (!editionKey) return null
  try {
    const res = await fetch(`https://openlibrary.org/books/${editionKey}.json`)
    if (!res.ok) return null
    const json = await res.json()
    const n = json.number_of_pages
    return typeof n === 'number' && n > 0 ? n : null
  } catch { return null }
}

export async function fetchMoreByAuthor(author) {
  // Open Library first.
  try {
    const res = await fetch(`https://openlibrary.org/search.json?author=${encodeURIComponent(author)}&limit=20`)
    if (!res.ok) throw new Error(`ol ${res.status}`)
    const json = await res.json()
    const seen = new Set()
    const out = []
    for (const d of (json.docs || [])) {
      const title = d.title
      if (!title || seen.has(clean(title))) continue
      seen.add(clean(title))
      out.push(olBook(d, author))
      if (out.length >= 5) break
    }
    if (out.length > 0) return { books: out, source: 'Open Library', error: false }
    return { books: [], source: null, error: false }
  } catch {}
  // Google Books backup.
  try {
    const res = await fetch(`https://www.googleapis.com/books/v1/volumes?q=inauthor:${encodeURIComponent(author)}&maxResults=10`)
    if (!res.ok) throw new Error(`gb ${res.status}`)
    const json = await res.json()
    const seen = new Set()
    const out = []
    for (const item of (json.items || [])) {
      const info = item.volumeInfo || {}
      if (!info.title || seen.has(clean(info.title))) continue
      seen.add(clean(info.title))
      out.push({
        title: info.title,
        author: (info.authors && info.authors[0]) || author,
        pages: info.pageCount || null,
        coverUrl: info.imageLinks?.thumbnail?.replace('http://', 'https://') || null,
        firstYear: info.publishedDate ? parseInt(info.publishedDate.slice(0, 4), 10) : null,
        genre: (info.categories && info.categories[0]) || null,
        summary: info.description ? info.description.slice(0, 240) : '',
      })
      if (out.length >= 5) break
    }
    if (out.length > 0) return { books: out, source: 'Google Books', error: false }
    return { books: [], source: null, error: false }
  } catch {}
  return { books: [], source: null, error: true }
}

// General web search: Open Library search.json?q= first. The author index
// (search/authors.json) enriches short queries — e.g. "Robin" also pulls
// the top matching author's books — then Google Books only when Open
// Library returns nothing or cannot be reached. Library books are NOT
// filtered out of the web list: a web result already on the shelf renders
// as "✓ In Library" instead of "+ Add", and addExternal refuses to
// duplicate it — that is the no-duplicate guarantee, at the row.
export async function fetchWebBooks(query) {
  const seen = new Set()
  const books = []
  const push = (b) => {
    if (!b.title || seen.has(clean(b.title))) return
    seen.add(clean(b.title))
    books.push(b)
  }
  let olOk = false
  try {
    const [generalRes, authorsRes] = await Promise.all([
      fetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=12`).then((r) => {
        if (!r.ok) throw new Error(`ol ${r.status}`)
        return r.json()
      }),
      fetch(`https://openlibrary.org/search/authors.json?q=${encodeURIComponent(query)}&limit=5`)
        .then((r) => (r.ok ? r.json() : { docs: [] }))
        .catch(() => ({ docs: [] })),
    ])
    olOk = true
    for (const d of (generalRes.docs || [])) push(olBook(d))
    // Top author whose name contains the query: add their best books too,
    // so a first-name query surfaces that author's work, not just titles.
    const ql = query.toLowerCase()
    const hit = (authorsRes.docs || []).find((a) => (a.name || '').toLowerCase().includes(ql) && (a.work_count || 0) > 0)
    if (hit && books.length < 8) {
      try {
        const ar = await fetch(`https://openlibrary.org/search.json?author=${encodeURIComponent(hit.name)}&limit=5`)
        if (ar.ok) {
          const aj = await ar.json()
          for (const d of (aj.docs || [])) push(olBook(d, hit.name))
        }
      } catch {}
    }
    if (books.length > 0) return { books: books.slice(0, 8), source: 'Open Library', error: false }
  } catch { /* fall through to Google Books */ }
  try {
    const res = await fetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=10`)
    if (!res.ok) throw new Error(`gb ${res.status}`)
    const json = await res.json()
    for (const item of (json.items || [])) {
      const info = item.volumeInfo || {}
      push({
        title: info.title,
        author: (info.authors && info.authors[0]) || 'Unknown author',
        pages: info.pageCount || null,
        coverUrl: info.imageLinks?.thumbnail?.replace('http://', 'https://') || null,
        firstYear: info.publishedDate ? parseInt(info.publishedDate.slice(0, 4), 10) : null,
        genre: (info.categories && info.categories[0]) || null,
        summary: info.description ? info.description.slice(0, 240) : '',
      })
    }
    if (books.length > 0) return { books: books.slice(0, 8), source: 'Google Books', error: false }
    return { books: [], source: null, error: false }
  } catch {
    // Both catalogues unreachable (Open Library failed first, or returned
    // nothing and Google Books then failed): honest error, not empty.
    return { books: [], source: null, error: !olOk }
  }
}

// One web result row: real cover (or a plain title/author placeholder,
// never a fake cover), title, author, year, pages, source label, and
// either "In Library" or "+ Add" with a Free Ebook / Paperback choice.
// The cover tile sits behind the remote image, so a slow load shows the
// tile and a dead URL keeps it — never a broken-image box.
function WebBookRow({ c, r, source, inLibraryBook, adding, addSource, setAddSource, onAdd, onConfirmAdd, onCancelAdd, onOpenLibrary, deadCovers, onCoverError }) {
  const key = `${r.title}|${r.author}`
  const [coverFailed, setCoverFailed] = useState(false)
  const [coverLoaded, setCoverLoaded] = useState(false)
  // Pages: the search result rarely carries a count, so when the chooser
  // opens, look up the Edition record for the exact pages. Whatever the
  // lookup finds pre-fills the optional Pages field; the reader can
  // correct it or leave it blank (the book can be edited later).
  const [pagesText, setPagesText] = useState('')
  const [pagesHint, setPagesHint] = useState('')
  useEffect(() => {
    if (!adding) return
    setPagesText(r.pages ? String(r.pages) : '')
    setPagesHint('')
    if (r.pages) return
    let live = true
    fetchEditionPages(r.editionKey).then((n) => {
      if (!live) return
      if (n) { setPagesText(String(n)); setPagesHint(`Found ${n} pages from the edition record.`) }
      else setPagesHint('No page count found for this edition — add it if you know it.')
    })
    return () => { live = false }
  }, [adding])
  const pagesValue = parseInt(pagesText, 10)
  const confirmPages = Number.isFinite(pagesValue) && pagesValue > 0 ? pagesValue : 0
  return (
    <View style={{ marginBottom: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {r.coverUrl && !deadCovers[r.coverUrl] && !coverFailed
          ? (
            <View style={{ width: 48, height: 72, borderRadius: 6, overflow: 'hidden', backgroundColor: COLORS.brown, padding: 4, justifyContent: 'center' }}>
              <Text style={{ fontFamily: 'Fraunces', color: '#FFF6E9', fontSize: 10, fontWeight: '700' }} numberOfLines={3}>{r.title}</Text>
              <Image source={{ uri: r.coverUrl }} onLoad={() => setCoverLoaded(true)} onError={() => { setCoverFailed(true); onCoverError(r.coverUrl) }} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, opacity: coverLoaded ? 1 : 0 }} resizeMode="cover" />
            </View>
          )
          : <View style={{ width: 48, height: 72, borderRadius: 6, backgroundColor: COLORS.brown, padding: 4, justifyContent: 'center' }}>
              <Text style={{ fontFamily: 'Fraunces', color: '#FFF6E9', fontSize: 10, fontWeight: '700' }} numberOfLines={3}>{r.title}</Text>
            </View>}
        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text style={{ fontFamily: 'Fraunces', fontSize: 15, color: c.text, fontWeight: '700' }} numberOfLines={2}>{r.title}</Text>
          <Text style={{ fontFamily: 'Inter', fontSize: 12, color: c.muted, marginTop: 2 }}>
            {r.author}{r.pages ? ` · ${r.pages} pages` : ''}{r.firstYear ? ` · ${r.firstYear}` : ''}
          </Text>
          <Text style={{ fontFamily: 'Inter', fontSize: 11, color: c.muted, marginTop: 2 }}>via {source}</Text>
        </View>
        {inLibraryBook ? (
          <TouchableOpacity
            onPress={onOpenLibrary}
            style={{ borderWidth: 1, borderColor: COLORS.terra, borderRadius: 999, paddingVertical: 10, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center', marginLeft: 8 }}
          >
            <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: COLORS.terra }}>✓ In Library</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            onPress={onAdd}
            style={{ backgroundColor: COLORS.terra, borderRadius: 999, paddingVertical: 10, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center', marginLeft: 8 }}
          >
            <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: '#fff' }}>+ Add</Text>
          </TouchableOpacity>
        )}
      </View>
      {adding && !inLibraryBook && (
        <View style={{ marginTop: 10, borderTopWidth: 1, borderTopColor: c.border, paddingTop: 10 }}>
          <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: c.text, marginBottom: 8 }}>Reading source</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            <Chip c={c} label="Free Ebook" active={addSource === 'ebook'} onPress={() => setAddSource(addSource === 'ebook' ? null : 'ebook')} />
            <Chip c={c} label="Paperback" active={addSource === 'paperback'} onPress={() => setAddSource(addSource === 'paperback' ? null : 'paperback')} />
          </View>
          <Text style={{ fontFamily: 'Inter', fontSize: 13, fontWeight: '700', color: c.text, marginTop: 4, marginBottom: 4 }}>Pages (optional)</Text>
          <TextInput value={pagesText} onChangeText={setPagesText} placeholder="e.g. 320" placeholderTextColor={c.muted} keyboardType="numeric" returnKeyType="done"
            style={{ backgroundColor: c.inputBg, borderWidth: 1, borderColor: c.border, borderRadius: 10, padding: 10, color: c.text, fontFamily: 'Inter', fontSize: 14, minHeight: 48 }} />
          {pagesHint ? <Text style={{ fontFamily: 'Inter', fontSize: 12, color: c.muted, marginTop: 4 }}>{pagesHint}</Text> : null}
          {!addSource && <Text style={{ fontFamily: 'Inter', fontSize: 13, color: COLORS.terra, fontWeight: '700', marginTop: 8 }}>Choose Free Ebook or Paperback first.</Text>}
          <View style={{ flexDirection: 'row', marginTop: 10 }}>
            <Btn label="Add to Library" primary disabled={!addSource} onPress={() => onConfirmAdd(confirmPages)} style={{ flex: 1, marginRight: 6 }} />
            <Btn label="Cancel" onPress={onCancelAdd} style={{ flex: 1, marginLeft: 6 }} />
          </View>
        </View>
      )}
    </View>
  )
}

export function GlobalSearch({ navigation, onActiveChange }) {
  const { state, addBook, flags } = useStore()
  // The "From the web" live search is behind the online_search_enabled
  // flag; when it is off, the web section is not fetched at all and the
  // screen says so. Library search always works, flag or no flag.
  const webOn = flagOn(flags, 'online_search_enabled')
  const theme = themeFor(state.theme)
  const c = themeColors(theme)
  const [query, setQuery] = useState('')
  const [web, setWeb] = useState(null)
  const [webState, setWebState] = useState('idle')
  const [deadCovers, setDeadCovers] = useState({})
  const [addingKey, setAddingKey] = useState(null)
  // No source pre-selected: the Add to Library button stays disabled
  // until the reader picks Free Ebook or Paperback — a tap with nothing
  // chosen must show the hint, never silently do nothing.
  const [addSource, setAddSource] = useState(null)
  const [retryTick, setRetryTick] = useState(0)
  const cacheRef = useRef({})
  const reqRef = useRef(0)
  const focused = useIsFocused()

  const active = query.trim().length > 0
  const q = query.trim().toLowerCase()
  const books = state.books

  useEffect(() => { if (onActiveChange) onActiveChange(active) }, [active])

  // Android hardware back while a search is open clears the search
  // first (same as tapping ×) instead of leaving the screen; when no
  // search is active the event falls through to React Navigation's
  // stack back, which pops the screen or exits from a tab root.
  useEffect(() => {
    if (!focused || !active) return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setQuery(''); return true })
    return () => sub.remove()
  }, [focused, active])

  const matches = !active ? [] : books.filter((b) =>
    [b.title, b.author, b.genre, (b.tags || []).join(' '), (b.notes || []).join(' '), b.summary || '']
      .join(' ').toLowerCase().includes(q))

  // The author the query is about: an author name the query matches, or
  // the single author shared by every result (e.g. typing a title).
  const namedAuthors = [...new Set(books.map((b) => b.author))].filter((a) => a.toLowerCase().includes(q))
  let author = namedAuthors[0] || null
  if (!author && matches.length > 0) {
    const uniq = [...new Set(matches.map((b) => b.author))]
    if (uniq.length === 1) author = uniq[0]
  }
  const inLibraryOthers = author ? books.filter((b) => b.author === author && !matches.some((m) => m.id === b.id)) : []

  // Web section: debounced live search. Author queries use the author
  // search ("More from this author"); everything else uses the general
  // catalogue search. Cached per query/author; stale responses ignored.
  const webKey = author ? `author:${author}` : `q:${query.trim().toLowerCase()}`
  useEffect(() => {
    if (!active) { setWeb(null); setWebState('idle'); return }
    if (!webOn) { setWeb(null); setWebState('off'); return }
    const key = webKey
    if (cacheRef.current[key]) {
      const hit = cacheRef.current[key]
      setWeb(hit)
      setWebState(hit.books.length > 0 ? 'done' : (hit.error ? 'error' : 'empty'))
      return
    }
    setWeb(null); setWebState('loading')
    const id = ++reqRef.current
    const t = setTimeout(async () => {
      const result = author
        ? await fetchMoreByAuthor(author)
        : await fetchWebBooks(query.trim())
      if (reqRef.current !== id) return
      const norm = { books: result.books, source: result.source, error: !!result.error }
      cacheRef.current[key] = norm
      setWeb(norm)
      setWebState(norm.books.length > 0 ? 'done' : (norm.error ? 'error' : 'empty'))
    }, 400)
    return () => clearTimeout(t)
  }, [active, webKey, retryTick, webOn])

  const retryWeb = () => {
    delete cacheRef.current[webKey]
    setRetryTick((n) => n + 1)
  }

  const isInLibrary = (r) => books.find((b) => clean(b.title) === clean(r.title) && clean(b.author) === clean(r.author)) || null

  const addExternal = (r, sourceChoice, pagesOverride) => {
    const existing = isInLibrary(r)
    if (existing) { navigation.navigate('Detail', { id: existing.id }); return }
    const genre = (r.genre && r.genre.length <= 30)
      ? r.genre
      : ((author && (matches.find((b) => b.author === author) || {}).genre) || 'Fiction')
    const book = {
      id: uid(), title: r.title, author: r.author, pages: pagesOverride || r.pages || 0, pagesRead: 0,
      rating: null, genre, source: sourceChoice, status: 'tbr', favorite: false,
      cover: null, coverUrl: r.coverUrl || null, tags: [genre], summary: r.summary || '', notes: [],
    }
    addBook(book)
    navigation.navigate('Detail', { id: book.id })
  }

  const goDetail = (id) => navigation.navigate('Detail', { id })

  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.inputBg, borderWidth: 1, borderColor: c.border, borderRadius: 12, paddingLeft: 12, minHeight: 48 }}>
        <Text style={{ fontSize: 18, color: c.muted, marginRight: 8 }}>⌕</Text>
        <TextInput
          value={query} onChangeText={setQuery} placeholder="Search title, author, genre or notes…" placeholderTextColor={c.muted}
          returnKeyType="search" clearButtonMode="while-editing"
          style={{ flex: 1, color: c.text, fontFamily: 'Inter', fontSize: 15, paddingVertical: 12 }}
        />
        {query.length > 0 && (
          <TouchableOpacity onPress={() => setQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={{ paddingHorizontal: 12, paddingVertical: 12, minWidth: 44, alignItems: 'center' }}>
            <Text style={{ fontSize: 18, color: c.muted }}>×</Text>
          </TouchableOpacity>
        )}
      </View>

      {active && (
        <Glass c={c} style={{ marginTop: 10 }}>
          {/* Section 1 — In your library */}
          {matches.length === 0 ? (
            <Text style={{ fontFamily: 'Inter', fontSize: 14, color: c.muted, lineHeight: 20 }}>
              No books in your library match "{query.trim()}".
            </Text>
          ) : (
            <>
              <Text style={{ fontFamily: 'Inter', fontSize: 11, letterSpacing: 1, color: c.muted }}>
                {matches.length} RESULT{matches.length === 1 ? '' : 'S'} IN YOUR LIBRARY
              </Text>
              <View style={{ marginTop: 10 }}>
                {matches.map((b) => <BookRow key={b.id} c={c} book={b} onPress={() => goDetail(b.id)} />)}
              </View>
            </>
          )}

          {/* Section 2 — From the web (real books, live from the catalogue) */}
          <View style={{ marginTop: 14, borderTopWidth: 1, borderTopColor: c.border, paddingTop: 12 }}>
            <Text style={{ fontFamily: 'Inter', fontSize: 11, letterSpacing: 1, color: c.muted }}>FROM THE WEB</Text>
            <Text style={{ fontFamily: 'Fraunces', fontSize: 18, color: c.text, fontWeight: '700', marginTop: 4 }}>
              {author ? `More from ${author}` : 'Real books online'}
            </Text>
            {!author && (
              <Text style={{ fontFamily: 'Inter', fontSize: 12, color: c.muted, marginTop: 2 }}>
                Live results from the book catalogue — not in your library yet.
              </Text>
            )}
            {author && inLibraryOthers.length > 0 && (
              <View style={{ marginTop: 10 }}>
                {inLibraryOthers.map((b) => <BookRow key={b.id} c={c} book={b} onPress={() => goDetail(b.id)} />)}
                <Text style={{ fontFamily: 'Inter', fontSize: 12, color: c.muted }}>Also in your library.</Text>
              </View>
            )}
            {webState === 'off' && (
              <Text style={{ fontFamily: 'Inter', fontSize: 13, color: c.muted, marginTop: 10 }}>
                Web search is turned off right now — your library search above still works.
              </Text>
            )}
            {webState === 'loading' && (
              <Text style={{ fontFamily: 'Inter', fontSize: 13, color: c.muted, marginTop: 10 }}>Searching the web…</Text>
            )}
            {webState === 'error' && (
              <View style={{ marginTop: 10 }}>
                <Text style={{ fontFamily: 'Inter', fontSize: 13, color: c.muted, lineHeight: 20 }}>
                  Could not reach the book catalogue right now — check your connection and try again.
                </Text>
                <Btn label="Retry" onPress={retryWeb} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
              </View>
            )}
            {webState === 'empty' && (
              <Text style={{ fontFamily: 'Inter', fontSize: 13, color: c.muted, marginTop: 10 }}>
                {author
                  ? `No other books by ${author} found online right now.`
                  : `No books found online for "${query.trim()}" either.`}
              </Text>
            )}
            {webState === 'done' && web && (
              <View style={{ marginTop: 10 }}>
                {web.books.map((r) => {
                  const key = `${r.title}|${r.author}`
                  const inLib = isInLibrary(r)
                  return (
                    <WebBookRow
                      key={key} c={c} r={r} source={web.source}
                      inLibraryBook={inLib}
                      adding={addingKey === key}
                      addSource={addSource} setAddSource={setAddSource}
                      onAdd={() => { setAddingKey(key); setAddSource(null) }}
                      onConfirmAdd={(pages) => { setAddingKey(null); addExternal(r, addSource, pages) }}
                      onCancelAdd={() => setAddingKey(null)}
                      onOpenLibrary={() => goDetail(inLib.id)}
                      deadCovers={deadCovers}
                      onCoverError={(url) => setDeadCovers((d) => ({ ...d, [url]: true }))}
                    />
                  )
                })}
                <Text style={{ fontFamily: 'Inter', fontSize: 12, color: c.muted }}>
                  {author ? `Other books by ${author}` : 'Real books'} from {web.source}. Tap + Add to put one on your shelf.
                </Text>
              </View>
            )}
          </View>
        </Glass>
      )}
    </View>
  )
}
