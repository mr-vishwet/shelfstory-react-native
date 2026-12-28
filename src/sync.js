// Data sync between app state and Supabase.
//
// When Supabase is configured (see src/supabase.js) books, reading
// sessions and the single-user profile read from / write to Supabase.
// When it is not configured every function here is a silent no-op and
// the app keeps using AsyncStorage exactly as before.
//
// Single user, no auth: every row carries user_id 'aditya'. There is no
// per-user filtering to do until auth lands in a later branch.
//
// Ported from the web app (shelfstory-react/src/sync.js) - same tables,
// same row shapes, same USER_ID - so web and mobile read and write the
// same Supabase rows.
//
// NORMALIZED SHAPE (migration 002_normalized_schema.sql):
//   authors (id, name) <- books.author_id
//   genres (id, name)  <- book_genres (book_id, genre_id)
//   books keeps its author / genre TEXT columns as a read-compatible
//   cache (the web app still reads/writes them), but the normalized
//   tables are the source of truth on this client.
//   books also carries favorite, summary and external_ids (reader
//   references: olEditionKey / ocaid / googleBooksId / isbn).
//   profiles carries goal_total, quote, theme, preferences (shelf +
//   wrap) and the stats baseline (migration 001_profile_prefs.sql).
//
// PRE-MIGRATION SAFETY: the app must keep working before migrations 001
// and 002 have been run on the live project. Every read uses select('*')
// or falls back to the plain column set, and every write tries the full
// row first and retries with the legacy column set when the database
// complains about a missing column/table. A failed cloud write is
// logged and never breaks the UI; AsyncStorage remains the local copy
// of truth.
import { supabase, isSupabaseConfigured } from './supabase.js'

const USER_ID = 'aditya'

const COVER_COLORS = ['#1d2f4a', '#233a6b', '#c98f2e', '#b4551f', '#7a6a4f', '#5b7a4a']
const colorFor = (id) => {
  let h = 0
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return COVER_COLORS[h % COVER_COLORS.length]
}

// A database error that means "this column/table does not exist yet" -
// i.e. the migration has not been run. Anything else is a real failure
// and is not retried with the legacy shape.
function isMissingColumnError(err) {
  const msg = `${err?.message || ''} ${err?.details || ''} ${err?.hint || ''}`.toLowerCase()
  return msg.includes('column') || msg.includes('does not exist') || msg.includes('could not find')
}

// App book -> Supabase books row (full, normalized shape).
// ctx: { authorIds: Map(authorName -> id), minutesByBook: Map(bookId -> minutes) }
function toRow(b, ctx) {
  return {
    id: b.id,
    user_id: USER_ID,
    title: b.title,
    author: b.author,
    author_id: (ctx.authorIds && ctx.authorIds.get(b.author)) || null,
    total_pages: b.pages,
    pages_read: b.pagesRead,
    status: b.status,
    rating: b.rating ?? null,
    genre: b.genre ?? null,
    reading_source: b.source,
    date_started: b.dateStarted || null,
    date_finished: b.dateFinished || null,
    minutes_read: (ctx.minutesByBook && ctx.minutesByBook.get(b.id)) || 0,
    notes: (b.notes || []).join('\n'),
    cover_url: b.cover || null,
    favorite: !!b.favorite,
    summary: b.summary || '',
    external_ids: b.externalIds || {},
  }
}

// App book -> Supabase books row, legacy column set (pre-migration 002).
function toLegacyRow(b) {
  return {
    id: b.id,
    user_id: USER_ID,
    title: b.title,
    author: b.author,
    total_pages: b.pages,
    pages_read: b.pagesRead,
    status: b.status,
    rating: b.rating ?? null,
    genre: b.genre ?? null,
    reading_source: b.source,
    date_started: null,
    date_finished: null,
    minutes_read: 0,
    notes: (b.notes || []).join('\n'),
    cover_url: b.cover || null,
  }
}

// Supabase books row -> app book. authorName / genreNames come from the
// joined authors / book_genres rows when the normalized tables exist;
// otherwise the cached author / genre text columns are used.
function fromRow(r, authorName, genreNames) {
  const genres = genreNames && genreNames.length > 0 ? genreNames : (r.genre ? [r.genre] : [])
  return {
    id: r.id,
    title: r.title,
    author: authorName || r.author,
    pages: r.total_pages,
    pagesRead: r.pages_read,
    rating: r.rating,
    genre: genres[0] || r.genre || 'Fiction',
    source: r.reading_source,
    status: r.status,
    favorite: !!r.favorite,
    color: colorFor(r.id),
    cover: r.cover_url || null,
    tags: genres,
    summary: r.summary || '',
    notes: r.notes ? r.notes.split('\n').filter(Boolean) : [],
    externalIds: r.external_ids || {},
    dateStarted: r.date_started || null,
    dateFinished: r.date_finished || null,
    minutesRead: r.minutes_read || 0,
  }
}

function profileToRow(state) {
  const profile = state.profile || {}
  const stats = state.stats || {}
  return {
    id: USER_ID,
    name: profile.name || 'Aditya Bhaskar',
    bio: profile.bio || '',
    goal_total: profile.goalTotal || 30,
    quote: profile.quote || '',
    theme: state.theme || 'mahogany',
    preferences: { shelf: state.shelf || {}, wrap: state.wrap || {} },
    stats_hours: stats.hours || 0,
    stats_pages: stats.pages || 0,
    stats_streak_days: stats.streakDays || 0,
    stats_books_read: stats.booksRead || 0,
  }
}

// Profiles row -> partial-state patch. Only keys the row actually has
// are included, so a pre-migration row (name/bio only) cannot wipe the
// local theme, stats or preferences with undefined.
function profilePatchFromRow(r) {
  const patch = { profile: { name: r.name, bio: r.bio } }
  if (r.goal_total != null) patch.profile.goalTotal = r.goal_total
  if (r.quote != null) patch.profile.quote = r.quote
  if (r.theme) patch.theme = r.theme
  const prefs = r.preferences || {}
  if (prefs.shelf && Object.keys(prefs.shelf).length > 0) patch.shelf = prefs.shelf
  if (prefs.wrap && Object.keys(prefs.wrap).length > 0) patch.wrap = prefs.wrap
  if (r.stats_hours != null || r.stats_pages != null || r.stats_streak_days != null || r.stats_books_read != null) {
    patch.stats = {
      hours: r.stats_hours || 0,
      pages: r.stats_pages || 0,
      streakDays: r.stats_streak_days || 0,
      booksRead: r.stats_books_read || 0,
    }
  }
  return patch
}

// Load books, reading sessions and profile from Supabase.
// Returns a partial-state patch, or null when there is nothing stored yet
// (first run: the local seed data stays and is pushed up on first save).
export async function loadFromSupabase() {
  if (!isSupabaseConfigured) return null
  const patch = {}
  const { data: profileRows, error: profileErr } = await supabase
    .from('profiles').select('*').eq('id', USER_ID).limit(1)
  if (!profileErr && profileRows && profileRows[0]) {
    Object.assign(patch, profilePatchFromRow(profileRows[0]))
  }
  // Books: try the normalized join first (authors + genres), fall back
  // to the plain table when the migration has not been run yet.
  let bookRows = null
  const joined = await supabase
    .from('books').select('*, authors(name), book_genres(genres(name))').eq('user_id', USER_ID)
  if (!joined.error && joined.data) {
    bookRows = joined.data.map((r) => {
      const authorName = r.authors ? r.authors.name : null
      const genreNames = (r.book_genres || []).map((bg) => bg.genres && bg.genres.name).filter(Boolean)
      return fromRow(r, authorName, genreNames)
    })
  } else {
    const plain = await supabase.from('books').select('*').eq('user_id', USER_ID)
    if (plain.error) throw plain.error
    bookRows = (plain.data || []).map((r) => fromRow(r, null, null))
  }
  if (bookRows && bookRows.length > 0) patch.books = bookRows
  const { data: sessionRows, error: sessionErr } = await supabase
    .from('reading_sessions').select('book_id, date, pages_read, minutes_spent').eq('user_id', USER_ID)
  if (sessionErr) throw sessionErr
  if (sessionRows && sessionRows.length > 0) {
    patch.logs = sessionRows.map((s) => ({
      bookId: s.book_id, date: s.date, pages: s.pages_read, minutes: s.minutes_spent,
    }))
  }
  // A reset leaves a detectable signature in the cloud: books exist, but
  // every one sits at 0 pages read and there are no sessions at all. The
  // stats baseline itself is not a cloud column, so without this the
  // seed totals would come back on a fresh install even though the
  // cloud data was reset. First run is unaffected: with no books stored
  // yet there is no patch.books and the local seed (with its stats) stays.
  if (bookRows && bookRows.length > 0 && bookRows.every((r) => (r.pages_read || 0) === 0)
    && (!sessionRows || sessionRows.length === 0) && !patch.stats) {
    patch.stats = { hours: 0, pages: 0, streakDays: 0, booksRead: 0 }
  }
  return patch
}

// Reset the reading stats in Supabase: delete every reading session and
// set every book back to 0 pages read (books finished before the reset go
// back to 'tbr', mirroring the local reset), and zero the stored stats
// baseline on the profile. The store's normal save effect pushes the
// same reset state up as well, so this is belt and braces - and it also
// covers the case where the cloud load has not landed yet and the save
// effect is still gated. No-op when Supabase is not configured; failures
// are logged and never break the UI, and the local reset has already
// been applied by then.
export async function resetStatsOnSupabase() {
  if (!isSupabaseConfigured) return
  try {
    await supabase.from('reading_sessions').delete().eq('user_id', USER_ID)
    await supabase.from('books').update({ pages_read: 0 }).eq('user_id', USER_ID)
    await supabase.from('books').update({ status: 'tbr' }).eq('user_id', USER_ID).eq('status', 'read')
    await supabase.from('profiles').update({
      stats_hours: 0, stats_pages: 0, stats_streak_days: 0, stats_books_read: 0,
    }).eq('id', USER_ID)
  } catch (err) {
    console.error('ShelfStory: Supabase stats reset failed (local reset still applied):', err)
  }
}

// Upsert the distinct authors of the given books and return a
// name -> id map. Empty map when the authors table does not exist yet
// (pre-migration) or the upsert fails - the books upsert then stores a
// null author_id and the author text column still carries the name.
async function authorIdMap(books) {
  const map = new Map()
  try {
    const names = [...new Set((books || []).map((b) => b.author).filter(Boolean))]
    if (names.length === 0) return map
    const { error } = await supabase.from('authors').upsert(
      names.map((name) => ({ name })), { onConflict: 'name' },
    )
    if (error) return map
    const { data, error: selErr } = await supabase.from('authors').select('id, name').in('name', names)
    if (selErr || !data) return map
    for (const a of data) map.set(a.name, a.id)
  } catch (err) {
    console.error('ShelfStory: author sync skipped:', err?.message || err)
  }
  return map
}

// Replace the genre links of one book with its tag list. No-op when the
// normalized tables do not exist yet.
async function syncBookGenres(book) {
  try {
    const tags = [...new Set((book.tags || []).filter(Boolean))]
    await supabase.from('book_genres').delete().eq('book_id', book.id)
    if (tags.length === 0) return
    const { error } = await supabase.from('genres').upsert(
      tags.map((name) => ({ name })), { onConflict: 'name' },
    )
    if (error) return
    const { data, error: selErr } = await supabase.from('genres').select('id, name').in('name', tags)
    if (selErr || !data) return
    const rows = data.map((g) => ({ book_id: book.id, genre_id: g.id }))
    if (rows.length > 0) await supabase.from('book_genres').insert(rows)
  } catch (err) {
    console.error('ShelfStory: genre sync skipped for', book.id, err?.message || err)
  }
}

// Persist the whole app state to Supabase. Fire-and-forget from the app:
// failures are logged to the console and never break the UI; AsyncStorage
// remains the local copy of truth.
export async function saveToSupabase(state) {
  if (!isSupabaseConfigured) return
  try {
    // Profile (full row, then legacy name/bio-only retry pre-migration).
    try {
      const { error } = await supabase.from('profiles').upsert(profileToRow(state))
      if (error && isMissingColumnError(error)) {
        const profile = state.profile || {}
        await supabase.from('profiles').upsert({
          id: USER_ID, name: profile.name || 'Aditya Bhaskar', bio: profile.bio || '',
        })
      } else if (error) throw error
    } catch (err) {
      console.error('ShelfStory: profile sync failed:', err?.message || err)
    }
    // Books.
    const minutesByBook = new Map()
    for (const l of (state.logs || [])) {
      minutesByBook.set(l.bookId, (minutesByBook.get(l.bookId) || 0) + (l.minutes || 0))
    }
    const books = state.books || []
    const ctx = { authorIds: await authorIdMap(books), minutesByBook }
    try {
      const { error } = await supabase.from('books').upsert(books.map((b) => toRow(b, ctx)))
      if (error && isMissingColumnError(error)) {
        await supabase.from('books').upsert(books.map(toLegacyRow))
      } else if (error) throw error
      for (const b of books) await syncBookGenres(b)
    } catch (err) {
      console.error('ShelfStory: book sync failed:', err?.message || err)
    }
    // Sessions are append-only in the app, so replace the stored set.
    try {
      await supabase.from('reading_sessions').delete().eq('user_id', USER_ID)
      const sessions = (state.logs || []).map((l) => ({
        book_id: l.bookId, user_id: USER_ID, date: l.date,
        pages_read: l.pages, minutes_spent: l.minutes,
      }))
      if (sessions.length > 0) await supabase.from('reading_sessions').insert(sessions)
    } catch (err) {
      console.error('ShelfStory: session sync failed:', err?.message || err)
    }
  } catch (err) {
    console.error('ShelfStory: Supabase sync failed (local data is safe):', err)
  }
}
