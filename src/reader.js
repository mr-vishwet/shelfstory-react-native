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
//      Archive) identifier for the edition, and the full book reads in
//      the archive.org BookReader. This is the full book, free.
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
  if (cached.ocaid) {
    return {
      kind: 'archive',
      url: `https://archive.org/details/${cached.ocaid}`,
      label: 'Archive.org — full book, free',
      previewOnly: false,
      externalIds: cached,
    }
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

  // 1. Open Library: full text on archive.org?
  const ol = await fetchJson(
    `${OL_SEARCH}?title=${encodeURIComponent(title)}&author=${encodeURIComponent(author)}&limit=5`,
  )
  let editionKey = null
  if (ol && Array.isArray(ol.docs)) {
    const withIa = ol.docs.filter((d) => Array.isArray(d.ia) && d.ia.length > 0)
    const exact = withIa.find((d) => cleanTitle(d.title) === cleanTitle(title))
    const pick = exact || withIa[0] || null
    if (pick) {
      const ocaid = pick.ia[0]
      editionKey = pick.cover_edition_key || (pick.edition_key && pick.edition_key[0]) || null
      return {
        kind: 'archive',
        url: `https://archive.org/details/${ocaid}`,
        label: 'Archive.org — full book, free',
        previewOnly: false,
        externalIds: { ...cached, ocaid, ...(editionKey ? { olEditionKey: editionKey } : {}) },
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
