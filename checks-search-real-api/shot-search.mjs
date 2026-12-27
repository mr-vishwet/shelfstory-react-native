// ShelfStory — global search with REAL web results: verification harness.
//
// Serves the Expo web export on 127.0.0.1:4174 and drives it in headless
// Chromium at 390x844. The VM's egress proxy refuses the headless
// browser's CONNECT tunnels, so live Open Library / Google Books fetches
// fail in this harness only (curl works, and the same fetch works on a
// real device). The catalogue requests are therefore intercepted and
// answered with the REAL Open Library payloads captured via curl into
// ol-*.json, and real cover bytes from covers/ — nothing is invented.
// A second pass (OFFLINE=true) makes every catalogue request fail, to
// verify the honest error state. No native emulator exists on this VM.
import puppeteer from 'puppeteer-core'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(ROOT, 'checks-search-real-api')
const DIST = path.join(ROOT, 'dist')
const PORT = 4174
const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`
const OFFLINE = process.argv.includes('--offline')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.map': 'application/json' }
function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname)
      let fp = path.join(DIST, urlPath === '/' ? 'index.html' : urlPath)
      if (!fs.existsSync(fp) || fs.statSync(fp).isDirectory()) fp = path.join(DIST, 'index.html')
      fs.readFile(fp, (err, data) => {
        if (err) { res.writeHead(404); res.end('nf'); return }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' })
        res.end(data)
      })
    })
    server.listen(PORT, '127.0.0.1', () => resolve(server))
  })
}

const load = (f) => JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8'))
const cannedQ = {
  robin: load('ol-q-robin.json'),
  'robin sharma': load('ol-q-robin-sharma.json'),
  dune: load('ol-q-dune.json'),
  'andy weir': load('ol-q-andy-weir.json'),
  'atomic habits': load('ol-q-atomic-habits.json'),
  sapiens: load('ol-q-sapiens.json'),
}
const cannedAuthors = {
  robin: load('ol-authors-robin.json'),
  'robin sharma': load('ol-authors-robin-sharma.json'),
  dune: load('ol-authors-dune.json'),
  'andy weir': load('ol-authors-andy-weir.json'),
  'atomic habits': load('ol-authors-atomic-habits.json'),
  sapiens: load('ol-authors-sapiens.json'),
}
const cannedAuthor = {
  'robin s. sharma': load('ol-author-robin-s-sharma.json'),
  'robin sharma': load('ol-author-robin-sharma.json'),
  'andy weir': load('ol-author-andy-weir.json'),
  'james clear': load('ol-author-james-clear.json'),
  'yuval noah harari': load('ol-author-yuval-noah-harari.json'),
  'frank herbert': load('ol-author-frank-herbert.json'),
  'howard pyle': load('ol-author-howard-pyle.json'),
}

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok, detail })
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (detail ? ' — ' + detail : ''))
}

const server = await serve()
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
const page = await browser.newPage()
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })

await page.setRequestInterception(true)
page.on('request', (req) => {
  const url = req.url()
  if (OFFLINE && (url.includes('openlibrary.org') || url.includes('googleapis.com'))) {
    req.respond({ status: 503, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{}' })
    return
  }
  if (url.includes('covers.openlibrary.org/b/id/')) {
    const m = url.match(/\/b\/id\/(\d+)-M\.jpg/)
    const fp = m && path.join(OUT, 'covers', `${m[1]}-M.jpg`)
    if (fp && fs.existsSync(fp)) { req.respond({ status: 200, contentType: 'image/jpeg', body: fs.readFileSync(fp) }); return }
    req.continue(); return
  }
  if (url.includes('openlibrary.org/search.json')) {
    const u = new URL(url)
    const q = (u.searchParams.get('q') || '').toLowerCase()
    const author = (u.searchParams.get('author') || '').toLowerCase()
    let body = null
    if (q && cannedQ[q]) body = cannedQ[q]
    else if (author && cannedAuthor[author]) body = cannedAuthor[author]
    else if (q === 'zzzzzqqq') body = { numFound: 0, docs: [] }
    else if (q || author) body = { numFound: 0, docs: [] } // unknown query: empty, not a live fetch (proxy blocks it)
    if (body) { req.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) }); return }
    req.continue(); return
  }
  if (url.includes('openlibrary.org/search/authors.json')) {
    const q = (new URL(url).searchParams.get('q') || '').toLowerCase()
    const body = cannedAuthors[q] || { numFound: 0, docs: [] }
    req.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) }); return
  }
  if (url.includes('openlibrary.org/books/') && url.endsWith('.json')) {
    // Edition-record lookup for exact pages (wart a). Canned from the
    // REAL records fetched via curl: OL7136095M Robin Hood 296,
    // OL9245407M Monk 224, OL9145776M Assassin's Apprentice 285.
    const cannedPages = { OL7136095M: 296, OL9245407M: 224, OL9145776M: 285 }
    const m = url.match(/\/books\/(OL\d+M)\.json/)
    const pages = m && cannedPages[m[1]]
    req.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(pages ? { number_of_pages: pages } : {}) })
    return
  }
  if (url.includes('googleapis.com/books')) {
    req.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ items: [] }) })
    return
  }
  req.continue()
})

async function hasText(s) { return page.evaluate((s) => document.body.innerText.includes(s), s) }
async function waitForText(s, timeout = 15000) {
  try { await page.waitForFunction((s) => document.body.innerText.includes(s), { timeout }, s); return true }
  catch { return false }
}
async function shot(name) { await page.screenshot({ path: path.join(OUT, name + '.png') }); console.log('SHOT', name) }
async function typeSearch(text) {
  const pt = await page.evaluate(() => {
    const ins = [...document.querySelectorAll('input[placeholder*="Search title"]')]
    for (const i of ins) {
      const r = i.getBoundingClientRect()
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2
      if (r.width > 0 && cy >= 0 && cy < window.innerHeight && cx >= 0 && cx < window.innerWidth && document.elementFromPoint(cx, cy) === i) return { x: cx, y: cy }
    }
    return null
  })
  if (!pt) { console.log('SEARCH INPUT NOT FOUND'); return false }
  await page.mouse.click(pt.x, pt.y)
  await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control')
  await page.keyboard.press('Backspace')
  await page.keyboard.type(text, { delay: 40 })
  await sleep(4500) // debounce + intercepted catalogue fetch
  return true
}
async function tapText(label) {
  const pt = await page.evaluate((label) => {
    const els = [...document.querySelectorAll('div,span')].filter((e) => e.children.length === 0 && (e.textContent || '').trim() === label)
    if (!els.length) return null
    const r = els[0].getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, label)
  if (!pt) { console.log('TAP FAIL', label); return false }
  await page.mouse.click(pt.x, pt.y)
  await sleep(1200)
  return true
}
async function clearSearch() { await tapText('×'); await sleep(800) }

await page.goto('http://127.0.0.1:4174/', { waitUntil: 'networkidle0', timeout: 60000 })
await sleep(4000)

if (!OFFLINE) {
  // --- 1. "Robin": zero library matches, real web books must appear ---
  await typeSearch('Robin')
  check('robin: library zero-match line shown', await hasText('No books in your library match "Robin".'))
  check('robin: web section headed FROM THE WEB / Real books online', (await hasText('FROM THE WEB')) && (await hasText('Real books online')))
  check('robin: Robin Hood (Howard Pyle) in web results', await hasText('Robin Hood'))
  check('robin: The Monk Who Sold His Ferrari (Robin Sharma)', await hasText('The Monk Who Sold His Ferrari'))
  check('robin: Assassin\'s Apprentice (Robin Hobb)', await hasText("Assassin's Apprentice"))
  check('robin: The 5 a.m. Club (Robin Sharma)', await hasText('The 5 a.m. Club'))
  check('robin: source labelled via Open Library', await hasText('via Open Library'))
  check('robin: real OL cover images rendered', await page.evaluate(() => [...document.querySelectorAll('img')].filter((im) => (im.src || '').includes('covers.openlibrary.org') && im.complete && im.naturalWidth > 0).length >= 4))
  check('robin: no dead-end text', !(await hasText('No books match "Robin"')))
  await shot('01-search-robin')

  // --- 2. Add to Library from a web row (source chooser, nothing
  // pre-selected; Add to Library disabled until a source is picked) ---
  await tapText('+ Add') // first + Add on screen = first web row (Robin Hood)
  check('add: source chooser appears', (await hasText('Reading source')) && (await hasText('Free Ebook')) && (await hasText('Paperback')))
  check('add: Pages (optional) field shown', await hasText('Pages (optional)'))
  check('add: nothing selected -> hint shown', await hasText('Choose Free Ebook or Paperback first.'))
  check('add: edition lookup fills exact pages', await waitForText('Found 296 pages from the edition record.', 8000))
  await shot('02-search-robin-add-chooser')
  await tapText('Add to Library') // disabled: must NOT navigate away
  check('add: disabled Add to Library is a no-navigation no-op', (await hasText('FROM THE WEB')) && !(await hasText('Log Paperback Progress')))
  await tapText('Paperback')
  check('add: hint clears once Paperback is chosen', !(await hasText('Choose Free Ebook or Paperback first.')))
  await tapText('Add to Library')
  check('add: opens Book Detail for the added book', await waitForText('Robin Hood', 8000) && (await hasText('Paperback · Manual Log') || await hasText('Log Paperback Progress')))
  check('add: added book starts at 296 pages, not 0', await hasText('0 of 296 pages'))
  await shot('03-detail-added-robin-hood')
  await tapText('← Back')
  await sleep(800)
  // Search again: the added book is now the single library match, so the
  // web section becomes "More from Howard Pyle" — and its first row must
  // be the book itself, as "In Library", not a second "+ Add".
  await typeSearch('Robin')
  check('add: re-search switches to More from Howard Pyle', await hasText('More from Howard Pyle'))
  check('add: added book shows In Library on re-search', await hasText('✓ In Library'))
  // Library count grew: Robin Hood now in library results.
  check('add: added book found in library section', await hasText('1 RESULT IN YOUR LIBRARY'))
  await clearSearch()

  // --- 3. Remaining queries ---
  await typeSearch('Robin Sharma')
  check('robin sharma: Monk + 5 a.m. Club in web results', (await hasText('The Monk Who Sold His Ferrari')) && (await hasText('The 5 a.m. Club')))
  await shot('04-search-robin-sharma')
  await clearSearch()

  await typeSearch('Dune')
  check('dune: 1 library result + More from Frank Herbert', (await hasText('1 RESULT IN YOUR LIBRARY')) && (await hasText('More from Frank Herbert')))
  check('dune: Dune Messiah in web results', await hasText('Dune Messiah'))
  await shot('05-search-dune')
  await clearSearch()

  await typeSearch('Andy Weir')
  check('andy weir: More from Andy Weir + The Martian', (await hasText('More from Andy Weir')) && (await hasText('The Martian')))
  await shot('06-search-andy-weir')
  await clearSearch()

  await typeSearch('Atomic Habits')
  check('atomic habits: library hit + More from James Clear', (await hasText('1 RESULT IN YOUR LIBRARY')) && (await hasText('More from James Clear')))
  await shot('07-search-atomic-habits')
  await clearSearch()

  await typeSearch('Sapiens')
  check('sapiens: library hit + More from Yuval Noah Harari', (await hasText('1 RESULT IN YOUR LIBRARY')) && (await hasText('More from Yuval Noah Harari')))
  await shot('08-search-sapiens')
  await clearSearch()

  // --- 4. Nonsense query: honest empty states in both sections ---
  await typeSearch('zzzzzqqq')
  check('nonsense: library empty line', await hasText('No books in your library match "zzzzzqqq".'))
  check('nonsense: web empty line', await hasText('No books found online for "zzzzzqqq" either.'))
  await shot('09-search-nonsense')
  await clearSearch()
} else {
  // --- Offline pass: every catalogue request fails -> honest error state ---
  await typeSearch('Robin')
  check('offline: library zero-match line still shown', await hasText('No books in your library match "Robin".'))
  check('offline: honest error state shown', await waitForText('Could not reach the book catalogue right now', 15000))
  check('offline: Retry button present', await hasText('Retry'))
  await shot('10-search-offline-robin')
  await typeSearch('Andy Weir')
  check('offline author: error state, not fake empty', await waitForText('Could not reach the book catalogue right now', 15000))
  await shot('11-search-offline-andy-weir')
}

console.log('ERRORS:', JSON.stringify(errors.slice(0, 10)))
const passed = results.filter((r) => r.ok).length
console.log(`RESULT: ${passed}/${results.length} PASS (${OFFLINE ? 'offline' : 'online-intercepted'})`)
fs.writeFileSync(path.join(OUT, OFFLINE ? 'results-offline.json' : 'results.json'), JSON.stringify({ mode: OFFLINE ? 'offline' : 'online-intercepted', passed, total: results.length, results, errors: errors.slice(0, 10) }, null, 2))
await browser.close()
server.close()
process.exit(passed === results.length ? 0 : 1)
