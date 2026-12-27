// ShelfStory mobile APK-fix pass — screenshot verification.
// Serves the Expo web export on 127.0.0.1:4174 and drives it in headless
// Chromium at 390x844. Walks the screens this pass changed (Home safe
// area, Manual Entry + cover finder, Detail notes, Reader timer, Stats
// export, Profile wrap, search chooser) and saves shots to checks-apk-fix/.
// Open Library requests are intercepted with the REAL captured payloads
// from checks-search-real-api/ (same as shot-search.mjs); the VM proxy
// blocks live fetches from headless Chromium only. No native emulator
// exists on this VM — this verifies the web export rendering of the
// changed screens, not a native run.
import puppeteer from 'puppeteer-core'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(ROOT, 'checks-apk-fix')
const SEARCH_DIR = path.join(ROOT, 'checks-search-real-api')
const DIST = path.join(ROOT, 'dist')
const PORT = 4174
const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
fs.mkdirSync(OUT, { recursive: true })

const load = (f) => JSON.parse(fs.readFileSync(path.join(SEARCH_DIR, f), 'utf8'))
const cannedQ = { robin: load('ol-q-robin.json'), dune: load('ol-q-dune.json') }
const cannedAuthors = { robin: load('ol-authors-robin.json'), dune: load('ol-authors-dune.json') }
const cannedAuthor = { 'howard pyle': load('ol-author-howard-pyle.json'), 'frank herbert': load('ol-author-frank-herbert.json') }
const cannedPages = { OL7136095M: 296, OL9245407M: 224, OL9145776M: 285 }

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

const server = await serve()
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
const page = await browser.newPage()
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('ERR_TUNNEL') && !m.text().includes('503')) errors.push(m.text()) })

await page.setRequestInterception(true)
page.on('request', (req) => {
  const url = req.url()
  if (url.includes('covers.openlibrary.org/b/id/')) {
    const m = url.match(/\/b\/id\/(\d+)-M\.jpg/)
    const fp = m && path.join(SEARCH_DIR, 'covers', `${m[1]}-M.jpg`)
    if (fp && fs.existsSync(fp)) { req.respond({ status: 200, contentType: 'image/jpeg', body: fs.readFileSync(fp) }); return }
    req.continue(); return
  }
  if (url.includes('openlibrary.org/books/') && url.endsWith('.json')) {
    const m = url.match(/\/books\/(OL\d+M)\.json/)
    const pages = m && cannedPages[m[1]]
    req.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(pages ? { number_of_pages: pages } : {}) })
    return
  }
  if (url.includes('openlibrary.org/search.json')) {
    const u = new URL(url)
    const q = (u.searchParams.get('q') || '').toLowerCase()
    const author = (u.searchParams.get('author') || '').toLowerCase()
    const title = (u.searchParams.get('title') || '').toLowerCase()
    let body = null
    if (q && cannedQ[q]) body = cannedQ[q]
    else if (title && cannedQ[title]) body = cannedQ[title]
    else if (author && cannedAuthor[author]) body = cannedAuthor[author]
    else if (q || author || title) body = { numFound: 0, docs: [] }
    if (body) { req.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) }); return }
    req.continue(); return
  }
  if (url.includes('openlibrary.org/search/authors.json')) {
    const q = (new URL(url).searchParams.get('q') || '').toLowerCase()
    req.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(cannedAuthors[q] || { numFound: 0, docs: [] }) })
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
async function tapText(label) {
  // Tab screens stay mounted when hidden, COVERED by the active screen:
  // their elements still have viewport rects, so a blind coordinate
  // click lands on the covering screen and does nothing. Only click a
  // candidate that is actually the topmost element at its own centre
  // (elementFromPoint), scrolling offscreen candidates into view first.
  const pt = await page.evaluate((label) => {
    const els = [...document.querySelectorAll('div,span')].filter((e) => e.children.length === 0 && (e.textContent || '').trim() === label)
    for (let round = 0; round < 4; round++) {
      for (const el of els) {
        const r = el.getBoundingClientRect()
        if (r.width === 0 || r.height === 0) continue
        const x = r.left + r.width / 2, y = r.top + r.height / 2
        if (x < 0 || x > window.innerWidth || y < 0 || y > window.innerHeight) continue
        if (document.elementFromPoint(x, y) === el) return { x, y }
      }
      const off = els.find((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.bottom > window.innerHeight || r.top < 0) })
      if (!off) return null
      off.scrollIntoView({ block: 'center' })
    }
    return null
  }, label)
  if (!pt) { console.log('TAP FAIL', label); return false }
  await page.mouse.click(pt.x, pt.y)
  await sleep(1200)
  return true
}
async function scrollToText(label) {
  const ok = await page.evaluate((label) => {
    const el = [...document.querySelectorAll('div,span')].find((e) => (e.textContent || '').trim() === label || (e.textContent || '').includes(label))
    if (!el) return false
    el.scrollIntoView({ block: 'center' })
    return true
  }, label)
  await sleep(800)
  return ok
}
async function typeInto(placeholder, text) {
  const pt = await page.evaluate((ph) => {
    const inputs = [...document.querySelectorAll('input')].filter((x) => (x.placeholder || '').includes(ph))
    for (const i of inputs) {
      const r = i.getBoundingClientRect()
      if (r.width > 0 && r.top >= 0 && r.bottom <= window.innerHeight) return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    }
    return null
  }, placeholder)
  if (!pt) { console.log('INPUT NOT FOUND', placeholder); return false }
  await page.mouse.click(pt.x, pt.y)
  await page.keyboard.type(text, { delay: 30 })
  await sleep(600)
  return true
}

await page.goto('http://127.0.0.1:4174/', { waitUntil: 'networkidle0', timeout: 60000 })
await sleep(4000)

await shot('01-home-top')
console.log('home greeting shown:', await hasText('Good evening'))

// Manual Entry: form top, then cover section with the finder.
await tapText('Manual Entry')
await shot('02-manual-entry-top')
await typeInto('Book title', 'Dune')
await scrollToText('Cover (optional)')
await shot('03-manual-entry-cover')
await tapText('Find covers online')
await waitForText('Showing', 15000)
await scrollToText('Find covers online')
await shot('04-cover-finder')
await tapText('View more')
await shot('05-cover-finder-viewmore')
console.log('cover finder max 10:', await hasText('Showing 10 covers'))

// Back to Home, open a book's Detail, check the notes hint.
await tapText('← Back')
await sleep(800)
await tapText('My Library')
await sleep(1000)
await tapText('Project Hail Mary')
await waitForText('Your Notes', 8000)
await shot('06-detail-top')
await scrollToText('Your Notes')
await tapText('Add Note') // empty note: must show the hint, not silently no-op
console.log('add-note empty hint:', await hasText('Write a note first'))
await shot('07-detail-notes-hint')

// Reader: start the timer, verify it counts.
await tapText('Start Reading')
await waitForText('Sample reader', 8000)
await shot('08-reader')
await tapText('▶ Start Timer')
await sleep(3500)
await shot('09-reader-timer-running')
console.log('timer running (00:03-00:05):', await page.evaluate(() => /00:0[3-5]/.test(document.body.innerText)))

// Stats: export on web downloads; screenshot the confirmation.
await tapText('← Close reader')
await sleep(800)
await tapText('← Back')
await sleep(800)
await tapText('Stats')
await sleep(1000)
await shot('10-stats-top')
await scrollToText('Export Stats')
await tapText('Export Stats')
await sleep(1000)
console.log('stats export msg:', await hasText('Stats exported'))
await shot('11-stats-exported')

// Profile: wrap section.
await tapText('Profile')
await sleep(1000)
await shot('12-profile-top')
await scrollToText('Your 2026 in Books')
await shot('13-profile-wrap')

// Search chooser on Home: Pages field + disabled Add to Library.
await tapText('Home')
await sleep(1000)
await typeInto('Search title', 'Robin')
await waitForText('FROM THE WEB', 15000)
await shot('14-search-robin')
await tapText('+ Add')
await waitForText('Pages (optional)', 8000)
await shot('15-search-chooser')
console.log('chooser hint shown:', await hasText('Choose Free Ebook or Paperback first.'))
console.log('edition pages found:', await hasText('Found 296 pages'))

console.log('ERRORS:', JSON.stringify(errors))
await browser.close()
server.close()
console.log('DONE')
