// Pure derivations from app state.
//
// Everything the screens display about the library must come from here
// (or from state directly) - never from hardcoded constants. When there
// is no data yet these return zeros / empty strings, never invented
// numbers: a chart with no finished books shows 0, not the old seed
// values that used to be hardcoded in data.js.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const GENRE_COLORS = ['#D96C4F', '#8B5E34', '#5b7a4a', '#c9a86a', '#1d2f4a', '#233a6b', '#b4551f', '#7a6a4f']
const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function dayKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function parseDate(s) {
  if (!s) return null
  const d = new Date(`${s}T00:00:00`)
  return Number.isNaN(d.getTime()) ? null : d
}

// Annual reading goal, from the profile (synced to Supabase). Default 30.
export function goalTotal(state) {
  return (state.profile && state.profile.goalTotal) || 30
}

// Genre breakdown of the library, from the books themselves.
export function genreSplit(state) {
  const books = state.books || []
  const counts = {}
  for (const b of books) {
    const g = b.genre || 'Uncategorized'
    counts[g] = (counts[g] || 0) + 1
  }
  const total = books.length || 1
  return Object.entries(counts)
    .map(([name, count], i) => ({
      name,
      count,
      pct: Math.round((count / total) * 100),
      color: GENRE_COLORS[i % GENRE_COLORS.length],
    }))
    .sort((a, b) => b.count - a.count)
}

// Reading source split: book counts from the library, hours from the
// reading sessions joined to each book's source.
export function sourceSplit(state) {
  const books = state.books || []
  const byId = {}
  for (const b of books) byId[b.id] = b.source || 'paperback'
  const out = { ebookBooks: 0, ebookHours: 0, paperbackBooks: 0, paperbackHours: 0 }
  for (const b of books) {
    if ((b.source || 'paperback') === 'ebook') out.ebookBooks += 1
    else out.paperbackBooks += 1
  }
  const minutes = { ebook: 0, paperback: 0 }
  for (const l of (state.logs || [])) {
    const src = byId[l.bookId] || 'paperback'
    minutes[src] = (minutes[src] || 0) + (l.minutes || 0)
  }
  out.ebookHours = Math.floor((minutes.ebook || 0) / 60)
  out.paperbackHours = Math.floor((minutes.paperback || 0) / 60)
  // Book-count shares, for the source bars. 0/0 when the library is empty.
  const totalBooks = books.length
  out.ebookPct = totalBooks ? Math.round((out.ebookBooks / totalBooks) * 100) : 0
  out.paperbackPct = totalBooks ? 100 - out.ebookPct : 0
  return out
}

// Minutes read per day for the current calendar week (Mon-Sun), from the
// reading sessions. Days with no session are 0.
export function weekMinutes(state) {
  const now = new Date()
  const day = now.getDay() // 0 = Sunday
  const monday = new Date(now)
  monday.setDate(now.getDate() - ((day + 6) % 7))
  monday.setHours(0, 0, 0, 0)
  const out = [0, 0, 0, 0, 0, 0, 0]
  for (const l of (state.logs || [])) {
    const d = parseDate(l.date)
    if (!d) continue
    const idx = Math.floor((d - monday) / 86400000)
    if (idx >= 0 && idx < 7) out[idx] += l.minutes || 0
  }
  return out.map((n, i) => ({ m: DAY_LABELS[i], n }))
}

export function todayMinutes(state) {
  const today = dayKey(new Date())
  return (state.logs || [])
    .filter((l) => l.date === today)
    .reduce((s, l) => s + (l.minutes || 0), 0)
}

// Books finished per month this year, from each book's recorded finish
// date. Books with no finish date recorded contribute 0 - the date is
// never guessed.
export function monthlyBooks(state) {
  const year = new Date().getFullYear()
  const out = MONTHS.map((m) => ({ m, n: 0 }))
  for (const b of (state.books || [])) {
    if (b.status !== 'read' || !b.dateFinished) continue
    const d = parseDate(b.dateFinished)
    if (d && d.getFullYear() === year) out[d.getMonth()].n += 1
  }
  return out
}

// Highest-rated book (ties: most pages read). Null when nothing is rated.
export function topBook(state) {
  const rated = (state.books || []).filter((b) => b.rating)
  if (rated.length === 0) return null
  return [...rated].sort((a, b) => (b.rating - a.rating) || ((b.pagesRead || 0) - (a.pagesRead || 0)))[0]
}

// Author with the most books on the shelf (ties: most pages read).
export function topAuthor(state) {
  const counts = {}
  for (const b of (state.books || [])) {
    const a = b.author || 'Unknown author'
    counts[a] = counts[a] || { books: 0, pages: 0 }
    counts[a].books += 1
    counts[a].pages += b.pagesRead || 0
  }
  const entries = Object.entries(counts)
  if (entries.length === 0) return ''
  entries.sort((x, y) => (y[1].books - x[1].books) || (y[1].pages - x[1].pages))
  return entries[0][0]
}

// Most common genre on the shelf, or '' when the library is empty.
export function favoriteGenre(state) {
  const split = genreSplit(state)
  return split.length > 0 ? split[0].name : ''
}

// Genre breakdown of the FINISHED books only (the Stats donut): same
// shape as genreSplit, counted over status === 'read'. Empty when
// nothing is finished yet.
export function readGenreSplit(state) {
  const books = (state.books || []).filter((b) => b.status === 'read')
  const counts = {}
  for (const b of books) {
    const g = b.genre || 'Uncategorized'
    counts[g] = (counts[g] || 0) + 1
  }
  const total = books.length || 1
  return Object.entries(counts)
    .map(([name, count], i) => ({
      name,
      count,
      pct: Math.round((count / total) * 100),
      color: GENRE_COLORS[i % GENRE_COLORS.length],
    }))
    .sort((a, b) => b.count - a.count)
}

// One-call year summary for the Stats / Profile / Reading screens: every
// derived value in one object, so the screens do not call ten functions
// each. topBook is the TITLE string ('' when nothing is rated);
// genreSplit here covers the finished books only (readGenreSplit).
export function yearSummary(state) {
  const tb = topBook(state)
  const books = state.books || []
  return {
    goalTotal: goalTotal(state),
    booksRead: books.filter((b) => b.status === 'read').length,
    topBook: tb ? tb.title : '',
    topAuthor: topAuthor(state),
    favoriteGenre: favoriteGenre(state),
    mostReadMonth: mostReadMonth(state),
    sourceSplit: sourceSplit(state),
    genreSplit: readGenreSplit(state),
    readGenreSplit: readGenreSplit(state),
    monthlyBooks: monthlyBooks(state),
    weekMinutes: weekMinutes(state),
    todayMinutes: todayMinutes(state),
  }
}

// Month with the most reading minutes this year, from the sessions.
export function mostReadMonth(state) {
  const year = new Date().getFullYear()
  const minutes = Array(12).fill(0)
  for (const l of (state.logs || [])) {
    const d = parseDate(l.date)
    if (d && d.getFullYear() === year) minutes[d.getMonth()] += l.minutes || 0
  }
  const max = Math.max(...minutes)
  if (max <= 0) return ''
  return MONTHS[minutes.indexOf(max)]
}
