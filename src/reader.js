// Online reader resolution for ShelfStory V1.
//
// NO downloads, NO saved files: the in-built Reader opens the book's
// own ONLINE copy inside the app (WebView), like a Kindle reading the
// online version. What is saved to Supabase is only the READING
// PROGRESS - pages_read on the book and the reading sessions (see
// src/sync.js and the honest-completion rule in src/store.js).
//
// Trusted sources ONLY - legal, authorised free libraries. Never
// Z-Library, LibGen, Anna's Archive, Sci-Hub, PDF Drive or any other
// unauthorised distribution source, not even as an "also try" link.
// For a commercial in-copyright book the honest result is usually
// just the Google Books preview + the Open Library page - that is
// correct, do not reach for anything else to fill the gap.
//
// Sources, checked in parallel:
//   1. archive.org full text - Open Library reports an `ia` (Internet
//      Archive) identifier for the edition, and the archive.org item is
//      VERIFIED to be a free full text via its metadata (see
//      archiveIsFullText). An `ia` id alone does NOT mean a free book:
//      archive.org also holds lending-restricted scans of in-copyright
//      books (collection "printdisabled") whose BookReader shows only
//      "Borrow Unavailable" + a limited preview - exactly the dead view
//      the user reported for Project Hail Mary (ocaid
//      projecthailmaryn0000andy, access-restricted-item: true). A
//      restricted copy is skipped, never opened as the reader.
//   2. Project Gutenberg - via the Gutendex API (free, no key). Only an
//      exact title + author match counts. Formats, in preference order:
//      text/html (reads in an iframe), application/pdf (reads in an
//      iframe), application/epub+zip (EPUB cannot render in an iframe -
//      the UI offers it as an external link and says so, never an empty
//      frame). A cached Gutenberg id is a stable public-domain fact and
//      needs no re-check.
//   3. Google Books embedded viewer - an embeddable volume opens in
//      Google's viewer. When viewability is ALL_PAGES it is the full
//      book; when PARTIAL it is a PREVIEW ONLY, and the UI says so -
//      Google Books never offers a full free read for most books, and
//      the app must not pretend otherwise.
//   4. Open Library edition page - has a Read link to the online copy.
//      Last-resort tab when the edition exists.
// Standard Ebooks has NO public search API (only an OPDS feed, too
// heavy to search per book), so it is not a source here.
//
// Evaluated and NOT added (2026-12-28): DOAB - its REST API answers 403
// "Your address is not allowed to access this API" from two independent
// networks, i.e. IP-restricted, not a usable public API; DOAJ - a public
// keyless article-search API exists, but it indexes journal articles,
// not books, so it is the wrong catalogue for a book reader; HathiTrust
// - the Bibliographic API is free, keyless and live, but lookup by
// identifier only (no title search), and the app has no identifier to
// look up (Open Library docs carry no OCLC/ISBN for the tested editions
// and direct ISBN lookups return empty records); NDLI - no public
// keyless per-title search API, registration / device handshake
// required. Libby stays out too (no public API, needs a library card).
//
// resolveSources(book) returns an ARRAY of source objects
//   { id, tabLabel, label, url | identifier, previewOnly, format? }
// ordered archive, Gutenberg, Google Books, Open Library (full books
// first, previews last, the Open Library page always last). Empty array
// when no trusted source has the book. resolveReader(book) returns the
// FIRST source, or null - the existing callers keep working. The
// resolved identifiers are cached on the book (externalIds) so the
// lookup runs once per book.
//
// The lookup is live (Open Library + Google Books + Gutendex APIs, the
// same catalogues as src/search.js) and runs when the Reader opens.
// It is a separate module so src/search.js stays untouched.
const OL_SEARCH = 'https://openlibrary.org/search.json'
const GB_SEARCH = 'https://www.googleapis.com/books/v1/volumes'
const IA_METADATA = 'https://archive.org/metadata'
const GUTENDEX = 'https://gutendex.com/books'

// Tab order: archive, Gutenberg, Google Books, Open Library last.
const SOURCE_RANK = { archive: 0, gutenberg: 1, 'google-books': 2, openlibrary: 3 }

// Is this archive.org item a genuinely free full text? The item's own
// metadata says so: `access-restricted-item: true` marks a
// lending-restricted scan (in-copyright, print-disability collection),
// `is_dark: true` marks a dark-archive item. Either one means the
// BookReader shows only a limited preview / "Borrow Unavailable", so
// it is NOT a full book. A metadata fetch that fails (offline, blocked)
// also counts as not verified - the BookReader could not load either.
async function archiveIsFullText(ocaid) {
  const meta = await fetchJson(`${IA_METADATA}/${encodeURIComponent(ocaid)}`, 10000)
  if (!meta || !meta.metadata) return false
  const m = meta.metadata
  const restricted = m['access-restricted-item']
  if (restricted === true || restricted === 'true') return false
  const dark = m['is_dark']
  if (dark === true || dark === 'true') return false
  return true
}

async function fetchJson(url, timeoutMs = 15000) {
  let controller = null
  let timer = null
  try {
    if (typeof AbortController !== 'undefined') {
      controller = new AbortController()
      timer = setTimeout(() => controller.abort(), timeoutMs)
    }
    const res = await fetch(url, controller ? { signal: controller.signal } : undefined)
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  } finally {
    if (timer) clearTimeout(timer)
  }
}

function cleanTitle(s) {
  return (s || '').trim().toLowerCase()
}

function normName(s) {
  return (s || '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim()
}

// Do the Gutendex author records match the book's author? Gutendex
// names are "Surname, Firstname" ("Austen, Jane"); the book stores
// "Jane Austen". Require the surname and (when known) the first name.
function authorMatches(gbAuthors, bookAuthor) {
  const parts = normName(bookAuthor).split(' ').filter(Boolean)
  if (parts.length === 0) return false
  const surname = parts[parts.length - 1]
  const first = parts[0]
  return (gbAuthors || []).some((a) => {
    const n = normName(a.name)
    return n.includes(surname) && (parts.length < 2 || n.includes(first))
  })
}

// Google Books embedded viewer page (JSAPI). Loads by ISBN when we have
// one, otherwise by the Google Books volume id. Runs inside a WebView;
// needs internet, like the rest of the online reader.
export function googleBooksViewerHtml(identifier) {
  const safe = String(identifier || '').replace(/[^A-Za-z0-9_: -]/g, '')
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">`
    + `<style>html,body{margin:0;padding:0;height:100%;background:#FFF6E9}#viewer{width:100%;height:100%}</style>`
    + `<script src="https://www.google.com/books/jsapi.js"></script>`
    + `<script>google.books.load();function init(){var v=new google.books.DefaultViewer(document.getElementById('viewer'));v.load('${safe}');}google.books.setOnLoadCallback(init);</script>`
    + `</head><body><div id="viewer"></div></body></html>`
}

// --- Source checks (each returns a source object or null) ---

// 1. archive.org, verified full text. Needs the shared Open Library
// search promise (one request, also used by the Open Library tab).
async function checkArchive(book, cached, olPromise, knownRestricted) {
  if (cached.ocaid) {
    // A cached `ia` id is only a full book if the item's metadata says
    // so. A restricted copy falls through instead of opening the dead
    // "Borrow Unavailable" preview as the reader.
    if (await archiveIsFullText(cached.ocaid)) {
      return {
        id: 'archive',
        tabLabel: 'Archive.org · Full book',
        label: 'Archive.org — full book, free',
        url: `https://archive.org/details/${cached.ocaid}`,
        previewOnly: false,
        externalIds: cached,
      }
    }
    knownRestricted.add(cached.ocaid)
  }
  // Live: Open Library can report several `ia` ids for one work
  // (different scans); check them in order - exact title match first -
  // and take the first one whose metadata proves it is a free full
  // text. A work whose every scan is lending-restricted (e.g. Project
  // Hail Mary, 2021) has no full book on archive.org at all.
  const ol = await olPromise
  if (!ol || !Array.isArray(ol.docs)) return null
  const candidates = []
  const seen = new Set()
  const addIa = (doc) => {
    if (!Array.isArray(doc.ia)) return
    const key = doc.cover_edition_key || (doc.edition_key && doc.edition_key[0]) || null
    for (const id of doc.ia) {
      if (id && !seen.has(id) && !knownRestricted.has(id)) {
        seen.add(id)
        candidates.push({ ocaid: id, editionKey: key })
      }
    }
  }
  const title = book.title || ''
  const exact = ol.docs.find((d) => cleanTitle(d.title) === cleanTitle(title) && Array.isArray(d.ia) && d.ia.length > 0)
  if (exact) addIa(exact)
  for (const d of ol.docs) addIa(d)
  for (const c of candidates.slice(0, 3)) {
    if (await archiveIsFullText(c.ocaid)) {
      return {
        id: 'archive',
        tabLabel: 'Archive.org · Full book',
        label: 'Archive.org — full book, free',
        url: `https://archive.org/details/${c.ocaid}`,
        previewOnly: false,
        externalIds: { ...cached, ocaid: c.ocaid, ...(c.editionKey ? { olEditionKey: c.editionKey } : {}) },
      }
    }
  }
  return null
}

// 2. Project Gutenberg via Gutendex. Only an exact title + author
// match counts - Gutendex search is fuzzy, so a near miss must not
// become a tab for the wrong book.
async function checkGutenberg(book, cached) {
  if (cached.gutenbergId && cached.gutenbergUrl) {
    // A cached Gutenberg id is a stable public-domain fact: no re-check.
    return {
      id: 'gutenberg',
      tabLabel: 'Project Gutenberg · Free ebook',
      label: 'Project Gutenberg — free ebook',
      url: cached.gutenbergUrl,
      previewOnly: false,
      format: cached.gutenbergFormat || 'html',
      externalIds: cached,
    }
  }
  const title = book.title || ''
  const author = book.author || ''
  const data = await fetchJson(
    `${GUTENDEX}/?search=${encodeURIComponent(`${title} ${author}`)}`,
    12000,
  )
  if (!data || !Array.isArray(data.results)) return null
  const match = data.results.find(
    (r) => cleanTitle(r.title) === cleanTitle(title) && authorMatches(r.authors, author),
  )
  if (!match) return null
  const formats = match.formats || {}
  // Preference: readable in an iframe first, EPUB last (external link).
  const pick = [
    ['text/html', 'html'],
    ['application/pdf', 'pdf'],
    ['application/epub+zip', 'epub'],
  ].find(([key]) => formats[key])
  if (!pick) return null
  const [formatKey, format] = pick
  return {
    id: 'gutenberg',
    tabLabel: 'Project Gutenberg · Free ebook',
    label: 'Project Gutenberg — free ebook',
    url: formats[formatKey],
    previewOnly: false,
    format,
    externalIds: {
      ...cached,
      gutenbergId: match.id,
      gutenbergFormat: format,
      gutenbergUrl: formats[formatKey],
    },
  }
}

// 3. Google Books embedded viewer.
async function checkGoogleBooks(book, cached) {
  if (cached.googleBooksId || cached.isbn) {
    return {
      id: 'google-books',
      tabLabel: cached.previewOnly ? 'Google Books · Preview only' : 'Google Books · Full book',
      label: cached.previewOnly ? 'Google Books viewer — preview only' : 'Google Books viewer — full book',
      identifier: cached.isbn ? `ISBN:${cached.isbn}` : cached.googleBooksId,
      previewOnly: !!cached.previewOnly,
      externalIds: cached,
    }
  }
  const title = book.title || ''
  const author = book.author || ''
  const gb = await fetchJson(
    `${GB_SEARCH}?q=intitle:${encodeURIComponent(title)}+inauthor:${encodeURIComponent(author)}&maxResults=5`,
  )
  if (!gb || !Array.isArray(gb.items)) return null
  for (const item of gb.items) {
    const access = item.accessInfo || {}
    if (!access.embeddable) continue
    const info = item.volumeInfo || {}
    const isbn13 = (info.industryIdentifiers || []).find((x) => x.type === 'ISBN_13')
    const isbn10 = (info.industryIdentifiers || []).find((x) => x.type === 'ISBN_10')
    const isbn = (isbn13 && isbn13.identifier) || (isbn10 && isbn10.identifier) || null
    const full = access.viewability === 'ALL_PAGES'
    return {
      id: 'google-books',
      tabLabel: full ? 'Google Books · Full book' : 'Google Books · Preview only',
      label: full ? 'Google Books viewer — full book' : 'Google Books viewer — preview only',
      identifier: isbn ? `ISBN:${isbn}` : item.id,
      previewOnly: !full,
      externalIds: {
        ...cached,
        googleBooksId: item.id,
        ...(isbn ? { isbn } : {}),
        previewOnly: !full,
      },
    }
  }
  return null
}

// 4. Open Library edition page, last resort (it has a Read link).
async function checkOpenLibrary(cached, olPromise) {
  if (cached.olEditionKey) {
    return {
      id: 'openlibrary',
      tabLabel: 'Open Library',
      label: 'Open Library — read view',
      url: `https://openlibrary.org/books/${cached.olEditionKey}`,
      previewOnly: false,
      externalIds: cached,
    }
  }
  const ol = await olPromise
  if (!ol || !Array.isArray(ol.docs)) return null
  const anyEdition = ol.docs.find((d) => d.cover_edition_key || (d.edition_key && d.edition_key[0]))
  if (!anyEdition) return null
  const editionKey = anyEdition.cover_edition_key || anyEdition.edition_key[0]
  return {
    id: 'openlibrary',
    tabLabel: 'Open Library',
    label: 'Open Library — read view',
    url: `https://openlibrary.org/books/${editionKey}`,
    previewOnly: false,
    externalIds: { ...cached, olEditionKey: editionKey },
  }
}

export async function resolveSources(book) {
  const cached = book.externalIds || {}
  const title = book.title || ''
  const author = book.author || ''
  // One shared Open Library request for the archive + Open Library
  // checks; Gutendex and Google Books run alongside it. Each check
  // has its own timeout and a failure in one never blocks the others.
  const olPromise = fetchJson(
    `${OL_SEARCH}?title=${encodeURIComponent(title)}&author=${encodeURIComponent(author)}&limit=5`,
  )
  const knownRestricted = new Set()
  const results = await Promise.allSettled([
    checkArchive(book, cached, olPromise, knownRestricted),
    checkGutenberg(book, cached),
    checkGoogleBooks(book, cached),
    checkOpenLibrary(cached, olPromise),
  ])
  const sources = []
  for (const r of results) {
    if (r.status === 'fulfilled' && r.value) sources.push(r.value)
  }
  // Deduplicate by id, then order: archive, Gutenberg, Google Books,
  // Open Library last. Full books sit before previews by construction:
  // Google Books is the only source that can be a preview, and it
  // ranks after both full-book sources.
  const seen = new Set()
  return sources
    .filter((s) => { if (seen.has(s.id)) return false; seen.add(s.id); return true })
    .sort((a, b) => SOURCE_RANK[a.id] - SOURCE_RANK[b.id])
}

export async function resolveReader(book) {
  const sources = await resolveSources(book)
  return sources[0] || null
}
