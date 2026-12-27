import puppeteer from 'puppeteer-core'
const OUT = 'checks-readability-search'
import fs from 'node:fs'
fs.mkdirSync(OUT, { recursive: true })
const browser = await puppeteer.launch({
  executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`,
  headless: true, args: ['--no-sandbox', '--disable-gpu'],
})
const page = await browser.newPage()
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 })
// The VM's egress proxy refuses the headless browser's CONNECT tunnels, so
// live Open Library fetches fail in this harness only (curl works, and the
// same fetch works on a real device). Intercept the author-search requests
// and answer with the real Open Library payloads captured via curl into
// ol-*.json, so the rendered recommendation row is verified with real data.
const canned = {
  'andy weir': JSON.parse(fs.readFileSync(`${OUT}/ol-andy-weir.json`, 'utf8')),
  'frank herbert': JSON.parse(fs.readFileSync(`${OUT}/ol-frank-herbert.json`, 'utf8')),
  'matt haig': JSON.parse(fs.readFileSync(`${OUT}/ol-matt-haig.json`, 'utf8')),
}
await page.setRequestInterception(true)
page.on('request', (req) => {
  const url = req.url()
  if (url.includes('openlibrary.org/search.json')) {
    const author = (new URL(url).searchParams.get('author') || '').toLowerCase()
    const hit = Object.entries(canned).find(([k]) => author.includes(k))
    if (hit) { req.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(hit[1]) }); return }
  }
  if (url.includes('googleapis.com/books')) { req.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ items: [] }) }); return }
  req.continue()
})
const errors = []
page.on('pageerror', e => errors.push(String(e)))
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
await page.goto('http://127.0.0.1:4174/', { waitUntil: 'networkidle0', timeout: 60000 })
await new Promise(r => setTimeout(r, 4500))
async function shot(name) { await page.screenshot({ path: `${OUT}/${name}.png` }); console.log('SHOT', name) }
async function tapText(label) {
  const pt = await page.evaluate((label) => {
    const els = [...document.querySelectorAll('div,span')].filter(e => {
      if (e.children.length !== 0) return false
      if ((e.textContent || '').trim() !== label) return false
      const r = e.getBoundingClientRect()
      return r.width > 0 && r.height > 0 && r.top >= 0 && r.top < window.innerHeight && r.left >= 0 && r.left < window.innerWidth
    })
    if (!els.length) return null
    const r = els[0].getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, label)
  if (!pt) { console.log('TAP FAIL', label); return false }
  await page.mouse.click(pt.x, pt.y)
  await new Promise(r => setTimeout(r, 1300))
  return true
}
async function wheel(n) {
  await page.mouse.move(195, 400)
  for (let i = 0; i < n; i++) { await page.mouse.wheel({ deltaY: 500 }); await new Promise(r => setTimeout(r, 400)) }
  await new Promise(r => setTimeout(r, 500))
}
async function scrollIntoViewText(label) {
  return page.evaluate((label) => {
    const el = [...document.querySelectorAll('div,span')].find(e => e.children.length === 0 && (e.textContent || '').trim() === label)
    if (!el) return false
    el.scrollIntoView({ block: 'start' })
    return true
  }, label)
}
async function typeSearch(text) {
  // Both Home and Library mount a search input; pick the one actually on
  // top at its centre point (the other tab's input is covered by its screen).
  const pt = await page.evaluate(() => {
    const ins = [...document.querySelectorAll('input[placeholder*="Search title"]')]
    for (const i of ins) {
      const r = i.getBoundingClientRect()
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2
      if (r.width > 0 && cy >= 0 && cy < window.innerHeight && cx >= 0 && cx < window.innerWidth && document.elementFromPoint(cx, cy) === i) {
        return { x: cx, y: cy }
      }
    }
    return null
  })
  if (!pt) { console.log('SEARCH INPUT NOT FOUND'); return false }
  await page.mouse.click(pt.x, pt.y)
  await page.keyboard.down('Control')
  await page.keyboard.press('a')
  await page.keyboard.up('Control')
  await page.keyboard.press('Backspace')
  await page.keyboard.type(text, { delay: 40 })
  await new Promise(r => setTimeout(r, 4000)) // debounce + Open Library fetch
  return true
}
async function clearSearch() {
  await tapText('×')
  await new Promise(r => setTimeout(r, 800))
}
async function bodyHas(s) { return page.evaluate((s) => document.body.innerText.includes(s), s) }
async function overflowProbe(label) {
  const r = await page.evaluate(() => {
    const wide = []
    document.querySelectorAll('body *').forEach(e => {
      const b = e.getBoundingClientRect()
      const t = (e.textContent || '').trim()
      if (t && b.width && b.right > 391.5 && b.left < 390 && b.top >= 0 && b.top < window.innerHeight) {
        wide.push({ text: t.slice(0, 40), right: Math.round(b.right) })
      }
    })
    return { docSW: document.documentElement.scrollWidth, wide: wide.slice(0, 5) }
  })
  console.log('OVERFLOW', label, JSON.stringify(r))
}

// --- 1. HOME mahogany ---
await shot('01-home-mahogany')
await overflowProbe('home')

// --- 2. GLOBAL SEARCH on Home: author name ---
await typeSearch('Andy Weir')
console.log('search Andy Weir: More row?', await bodyHas('More from Andy Weir'), '| Martian?', await bodyHas('The Martian'), '| via OL?', await bodyHas('Open Library'))
await shot('02-search-andy-weir-home')
await overflowProbe('search-andy')
// tap a result -> Detail
await tapText('Project Hail Mary')
console.log('detail reached?', await bodyHas('A lone astronaut wakes up'))
await shot('03-detail-phm')
await tapText('← Back')

// --- 3. Search by title (single-author rec) ---
await typeSearch('Dune')
console.log('search Dune: More from Frank Herbert?', await bodyHas('More from Frank Herbert'))
await shot('04-search-dune-home')
await clearSearch()

// --- 4. LIBRARY mahogany + search ---
await tapText('My Library')
await new Promise(r => setTimeout(r, 800))
await shot('05-library-mahogany')
await overflowProbe('library')
await typeSearch('Matt Haig')
console.log('search Matt Haig: More row?', await bodyHas('More from Matt Haig'))
await shot('06-search-matt-haig-library')
await clearSearch()
await wheel(3)
await shot('07-library-mahogany-bottom')

// --- 5. STATS / SHUFFLE / PROFILE mahogany ---
await tapText('Stats')
await new Promise(r => setTimeout(r, 800))
await shot('08-stats-mahogany')
await wheel(3); await shot('09-stats-mahogany-mid')
await wheel(3); await shot('10-stats-mahogany-bottom')
await tapText('Shuffle')
await new Promise(r => setTimeout(r, 800))
await shot('11-shuffle-mahogany')
await tapText('Shuffle My TBR')
await shot('12-shuffle-revealed')
await tapText('Profile')
await new Promise(r => setTimeout(r, 800))
await shot('13-profile-mahogany')
console.log('profile name Aditya Bhaskar?', await bodyHas('Aditya Bhaskar'), '| Alex anywhere?', await bodyHas('Alex Carter'))
await scrollIntoViewText('Themes — pick your room')
await new Promise(r => setTimeout(r, 600))
await shot('14-profile-themes')

// --- 6. ALL 5 THEMES: Home (+ Library/Stats on light themes) ---
const themes = [
  ['2. Dark Grand Academia', 'academia'],
  ['3. Dark Midnight Green', 'midnight-green'],
  ['4. Light Sunlit Cream', 'sunlit'],
  ['5. Light Cozy Garden', 'garden'],
]
for (const [label, slug] of themes) {
  await tapText('Profile')
  await new Promise(r => setTimeout(r, 800))
  await scrollIntoViewText('Themes — pick your room')
  await new Promise(r => setTimeout(r, 500))
  await scrollIntoViewText(label)
  await new Promise(r => setTimeout(r, 400))
  const ok = await tapText(label)
  console.log('theme tap', slug, ok)
  await tapText('Home')
  await new Promise(r => setTimeout(r, 900))
  await shot(`15-home-${slug}`)
  await overflowProbe(`home-${slug}`)
  if (slug === 'sunlit' || slug === 'garden') {
    await tapText('My Library')
    await new Promise(r => setTimeout(r, 800))
    await shot(`16-library-${slug}`)
    await tapText('Stats')
    await new Promise(r => setTimeout(r, 800))
    await shot(`17-stats-${slug}`)
    await tapText('Profile')
    await new Promise(r => setTimeout(r, 800))
    await shot(`18-profile-${slug}`)
  }
}

console.log('ERRORS:', JSON.stringify(errors.slice(0, 10)))
await browser.close()
