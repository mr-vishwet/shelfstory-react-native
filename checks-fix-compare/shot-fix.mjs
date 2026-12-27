import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const OUT = 'checks-fix-compare'
const DL = `${OUT}/downloads`
fs.mkdirSync(OUT, { recursive: true })
fs.mkdirSync(DL, { recursive: true })
const browser = await puppeteer.launch({
  executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`,
  headless: true, args: ['--no-sandbox', '--disable-gpu'],
})
const page = await browser.newPage()
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 })
const errors = []
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', e => errors.push(String(e)))
page.on('requestfailed', r => errors.push('REQFAIL ' + r.url()))
const client = await page.createCDPSession()
await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: `${process.cwd()}/${DL}` })

await page.goto('http://127.0.0.1:4174/', { waitUntil: 'networkidle0', timeout: 60000 })
await new Promise(r => setTimeout(r, 4000))

async function scrollerInfo() {
  return page.evaluate(() => {
    const divs = [...document.querySelectorAll('div')].filter(d => {
      const s = getComputedStyle(d)
      return (s.overflowY === 'auto' || s.overflowY === 'scroll') && d.scrollHeight > d.clientHeight + 20
    })
    return divs.map(d => { const r = d.getBoundingClientRect(); return { sh: d.scrollHeight, ch: d.clientHeight, top: Math.round(r.top), w: Math.round(r.width) } })
  })
}
async function scrollTo(y) {
  await page.evaluate((y) => {
    const divs = [...document.querySelectorAll('div')].filter(d => {
      const s = getComputedStyle(d)
      return (s.overflowY === 'auto' || s.overflowY === 'scroll') && d.scrollHeight > d.clientHeight + 20
    })
    divs.sort((a, b) => b.clientHeight - a.clientHeight)
    if (divs[0]) divs[0].scrollTop = y
  }, y)
  await new Promise(r => setTimeout(r, 700))
}
async function shot(name) {
  await page.screenshot({ path: `${OUT}/${name}.png` })
  console.log('SHOT', name)
}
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
  console.log('TAP', JSON.stringify(label), '->', JSON.stringify(pt))
  if (!pt) return false
  await page.mouse.click(pt.x, pt.y)
  await new Promise(r => setTimeout(r, 1300))
  return true
}
async function visibleText() {
  return page.evaluate(() => {
    const seen = []
    document.querySelectorAll('div,span').forEach(e => {
      if (e.children.length) return
      const t = (e.textContent || '').trim()
      if (!t) return
      const r = e.getBoundingClientRect()
      if (r.top >= 0 && r.top < window.innerHeight && r.left >= 0 && r.left < window.innerWidth) seen.push(t)
    })
    return seen.join(' | ')
  })
}
async function overflowAudit(screenName) {
  const res = await page.evaluate(() => {
    const bad = []
    document.querySelectorAll('body *').forEach(e => {
      const r = e.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) return
      if (r.left >= 0 && r.left < 390 && r.right > 391.5 && r.top >= -200 && r.top < window.innerHeight + 200) {
        bad.push({ tag: e.tagName, left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), text: (e.textContent || '').trim().slice(0, 45) })
      }
    })
    return bad.slice(0, 12)
  })
  console.log('OVERFLOW', screenName, JSON.stringify(res))
}

// 1. Home (greeting Aditya?)
await shot('01-home')
console.log('HOME TEXT:', (await visibleText()).slice(0, 300))
await overflowAudit('home')

// 2. Stats: top / mid / bottom
await tapText('Stats')
await shot('02-stats-top')
await overflowAudit('stats-top')
await scrollTo(650); await shot('02b-stats-mid')
await scrollTo(1400); await shot('02c-stats-bottom')
await scrollTo(0)
console.log('STATS TEXT:', (await visibleText()).slice(0, 400))

// 3. Shuffle unrevealed, then filter chips, then revealed
await tapText('Shuffle')
await shot('03-shuffle-unrevealed')
await overflowAudit('shuffle')
await tapText('Short Read')
console.log('AFTER Short Read:', (await visibleText()).slice(0, 300))
await shot('03b-shuffle-filtered')
await tapText('Shuffle My TBR')
await shot('03c-shuffle-revealed')
console.log('REVEALED TEXT:', (await visibleText()).slice(0, 300))
await tapText('Shuffle Again')
await shot('03d-shuffle-revealed-2')

// 4. Library grid + search
await tapText('My Library')
await shot('04-library-grid')
await overflowAudit('library')
await scrollTo(700); await shot('04b-library-grid-bottom')
await scrollTo(0)
// search for dune
await page.evaluate(() => {
  const els = [...document.querySelectorAll('input')]
  const inp = els.find(e => (e.placeholder || '').includes('Search your shelves'))
  if (inp) { const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set; setter.call(inp, 'dune'); inp.dispatchEvent(new Event('input', { bubbles: true })) }
})
await new Promise(r => setTimeout(r, 900))
await shot('04c-library-search-dune')
console.log('SEARCH TEXT:', (await visibleText()).slice(0, 300))
// clear search
await page.evaluate(() => {
  const els = [...document.querySelectorAll('input')]
  const inp = els.find(e => (e.placeholder || '').includes('Search your shelves'))
  if (inp) { const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set; setter.call(inp, ''); inp.dispatchEvent(new Event('input', { bubbles: true })) }
})
await new Promise(r => setTimeout(r, 700))

// 5. Detail PHM -> Reading (hero card, ring, 42 min, clip check)
await tapText('Project Hail Mary')
await shot('05-detail-phm')
await tapText('Start Reading')
await shot('06-reading-phm')
await overflowAudit('reading')
console.log('READING TEXT:', (await visibleText()).slice(0, 500))

// 6. Reader p1, then p10
await tapText('Read Now · Free Ebook')
await shot('07-reader-p1')
for (let i = 0; i < 9; i++) await tapText('Next Page →')
await shot('07b-reader-p10')
console.log('READER P10 TEXT:', (await visibleText()).slice(0, 400))

// 7. Profile: wrap save + export
await tapText('← Close reader')
await tapText('← Back')
await tapText('← Back')
await tapText('Profile')
await scrollTo(0)
await shot('08-profile-top')
await scrollTo(500); await shot('08b-profile-wrap')
await tapText('Save My Wrap')
await new Promise(r => setTimeout(r, 1500))
await shot('08c-profile-wrap-saved')
console.log('WRAP SAVED TEXT:', (await visibleText()).slice(0, 300))
await tapText('Export Image')
await new Promise(r => setTimeout(r, 2500))
await shot('08d-profile-wrap-exported')
console.log('WRAP EXPORT TEXT:', (await visibleText()).slice(0, 300))
console.log('DOWNLOADS:', JSON.stringify(fs.readdirSync(DL)))

// 8. Midnight Green theme -> Home, band probe
await scrollTo(900)
await tapText('3. Dark Midnight Green')
await tapText('Home')
await scrollTo(0)
await shot('09-home-midnight-green')
await scrollTo(2000)
await shot('09b-home-midnight-green-bottom')
const probe = await page.evaluate(() => {
  const out = []
  for (const y of [700, 750, 780, 800]) {
    const el = document.elementFromPoint(195, y)
    if (!el) { out.push({ y, el: null }); continue }
    const cs = getComputedStyle(el)
    out.push({ y, tag: el.tagName, bg: cs.backgroundColor, text: (el.textContent || '').trim().slice(0, 30) })
  }
  const imgs = [...document.querySelectorAll('img')].map(i => { const r = i.getBoundingClientRect(); return { src: (i.src || '').split('/').pop().slice(0, 40), top: Math.round(r.top), h: Math.round(r.height) } }).slice(0, 3)
  return { probe: out, imgs }
})
console.log('BAND PROBE', JSON.stringify(probe))

console.log('ERRORS:', JSON.stringify(errors))
await browser.close()
