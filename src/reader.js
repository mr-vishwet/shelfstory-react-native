// Online reader resolution for ShelfStory V1.
//
// NO downloads, NO saved files: the in-built Reader opens the book's
// own ONLINE copy inside the app (WebView), like a Kindle reading the
// online version. What is saved to Supabase is only the READING
// PROGRESS - pages_read on the book and the reading sessions (see
// src/sync.js and the honest-completion rule in src/store.js).
//
// Resolution order (first hit wins):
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
//   2. Google Books embedded viewer - an embeddable volume opens in
//      Google's viewer. When viewability is ALL_PAGES it is the full
//      book; when PARTIAL it is a PREVIEW ONLY, and the UI says so -
//      Google Books never offers a full free read for most books, and
//      the app must not pretend otherwise.
//   3. Open Library edition page - has a Read link to the online copy.
//      Fallback when the edition exists but no archive id was found.
// Returns { kind, url, label, previewOnly, externalIds } or null when
// no free online reader exists for the book. The resolved identifiers
// are cached on the book (externalIds) so the lookup runs once per book.
//
// The lookup is live (Open Library + Google Books APIs, the same
// catalogues as src/search.js) and runs when the Reader opens. It is a
// separate module so src/search.js stays untouched.
const OL_SEARCH = 'https://openlibrary.org/search.json'
const GB_SEARCH = 'https://www.googleapis.com/books/v1/volumes'
const IA_METADATA = 'https://archive.org/metadata'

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

export async function resolveReader(book) {
  const cached = book.externalIds || {}
  // IDs already proven restricted in this call - never re-check them.
  const knownRestricted = new Set()
  if (cached.ocaid) {
    // A cached `ia` id is only a full book if the item's metadata says
    // so. A restricted copy falls through to Google Books / the live
    // lookup below instead of opening the dead "Borrow Unavailable"
    // preview as the reader.
    if (await archiveIsFullText(cached.ocaid)) {
      return {
        kind: 'archive',
        url: `https://archive.org/details/${cached.ocaid}`,
        label: 'Archive.org — full book, free',
        previewOnly: false,
        externalIds: cached,
      }
    }
    knownRestricted.add(cached.ocaid)
  }
  if (cached.googleBooksId || cached.isbn) {
    return {
      kind: 'google-books',
      identifier: cached.isbn ? `ISBN:${cached.isbn}` : cached.googleBooksId,
      label: 'Google Books viewer',
      previewOnly: !!cached.previewOnly,
      externalIds: cached,
    }
  }
  if (cached.olEditionKey) {
    return {
      kind: 'openlibrary',
      url: `https://openlibrary.org/books/${cached.olEditionKey}`,
      label: 'Open Library — read view',
      previewOnly: false,
      externalIds: cached,
    }
  }

  const title = book.title || ''
  const author = book.author || ''

  // 1. Open Library: a VERIFIED full text on archive.org? Open Library
  // can report several `ia` ids for one work (different scans); check
  // them in order - exact title match first - and take the first one
  // whose metadata proves it is a free full text. A work whose every
  // scan is lending-restricted (e.g. Project Hail Mary, 2021) has no
  // full book on archive.org at all, and falls through below.
  const ol = await fetchJson(
    `${OL_SEARCH}?title=${encodeURIComponent(title)}&author=${encodeURIComponent(author)}&limit=5`,
  )
  let editionKey = null
  if (ol && Array.isArray(ol.docs)) {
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
    const exact = ol.docs.find((d) => cleanTitle(d.title) === cleanTitle(title) && Array.isArray(d.ia) && d.ia.length > 0)
    if (exact) addIa(exact)
    for (const d of ol.docs) addIa(d)
    for (const c of candidates.slice(0, 3)) {
      if (await archiveIsFullText(c.ocaid)) {
        editionKey = c.editionKey
        return {
          kind: 'archive',
          url: `https://archive.org/details/${c.ocaid}`,
          label: 'Archive.org — full book, free',
          previewOnly: false,
          externalIds: { ...cached, ocaid: c.ocaid, ...(editionKey ? { olEditionKey: editionKey } : {}) },
        }
      }
    }
    const anyEdition = ol.docs.find((d) => d.cover_edition_key || (d.edition_key && d.edition_key[0]))
    if (anyEdition) {
      editionKey = anyEdition.cover_edition_key || anyEdition.edition_key[0]
    }
  }

  // 2. Google Books: an embeddable volume?
  const gb = await fetchJson(
    `${GB_SEARCH}?q=intitle:${encodeURIComponent(title)}+inauthor:${encodeURIComponent(author)}&maxResults=5`,
  )
  if (gb && Array.isArray(gb.items)) {
    for (const item of gb.items) {
      const access = item.accessInfo || {}
      if (!access.embeddable) continue
      const info = item.volumeInfo || {}
      const isbn13 = (info.industryIdentifiers || []).find((x) => x.type === 'ISBN_13')
      const isbn10 = (info.industryIdentifiers || []).find((x) => x.type === 'ISBN_10')
      const isbn = (isbn13 && isbn13.identifier) || (isbn10 && isbn10.identifier) || null
      const full = access.viewability === 'ALL_PAGES'
      return {
        kind: 'google-books',
        identifier: isbn ? `ISBN:${isbn}` : item.id,
        label: full ? 'Google Books viewer — full book' : 'Google Books viewer — preview only',
        previewOnly: !full,
        externalIds: {
          ...cached,
          googleBooksId: item.id,
          ...(isbn ? { isbn } : {}),
          previewOnly: !full,
        },
      }
    }
  }

  // 3. Open Library edition page as the last resort (it has a Read link).
  if (editionKey) {
    return {
      kind: 'openlibrary',
      url: `https://openlibrary.org/books/${editionKey}`,
      label: 'Open Library — read view',
      previewOnly: false,
      externalIds: { ...cached, olEditionKey: editionKey },
    }
  }

  return null
}
