import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const OUT = 'checks-fix-compare'
const DL = `${OUT}/downloads`
fs.mkdirSync(OUT, { recursive: true })
fs.mkdirSync(DL, { recursive: true })
for (const f of fs.readdirSync(DL)) fs.unlinkSync(`${DL}/${f}`)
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

async function shot(name) { await page.screenshot({ path: `${OUT}/${name}.png` }); console.log('SHOT', name) }
async function hasText(s) { return page.evaluate((s) => document.body.innerText.includes(s), s) }
// in-page click on a leaf with exact text; last=true picks the tab-bar copy (DOM end)
async function clickEl(label, { last = false } = {}) {
  const ok = await page.evaluate((label, last) => {
    const els = [...document.querySelectorAll('div,span')].filter(e => e.children.length === 0 && (e.textContent || '').trim() === label)
    if (!els.length) return false
    const el = last ? els[els.length - 1] : els[0]
    el.click()
    return true
  }, label, last)
  console.log('CLICK', JSON.stringify(label), 'last=' + last, '->', ok)
  await new Promise(r => setTimeout(r, 1300))
  return ok
}
// click a leaf inside the scrollable screen that contains marker text
async function clickIn(label, marker) {
  const ok = await page.evaluate((label, marker) => {
    const mark = [...document.querySelectorAll('div,span')].find(e => e.children.length === 0 && (e.textContent || '').trim() === marker)
    if (!mark) return false
    let sc = mark
    while (sc && !(getComputedStyle(sc).overflowY === 'auto' || getComputedStyle(sc).overflowY === 'scroll')) sc = sc.parentElement
    if (!sc) return false
    const el = [...sc.querySelectorAll('div,span')].find(e => e.children.length === 0 && (e.textContent || '').trim() === label)
    if (!el) return false
    el.click()
    return true
  }, label, marker)
  console.log('CLICK-IN', JSON.stringify(label), 'in', JSON.stringify(marker), '->', ok)
  await new Promise(r => setTimeout(r, 1300))
  return ok
}
// scroll the screen containing marker text
async function scrollTo(y, marker) {
  await page.evaluate((y, marker) => {
    const mark = [...document.querySelectorAll('div,span')].find(e => e.children.length === 0 && (e.textContent || '').trim() === marker)
    if (!mark) return
    let sc = mark
    while (sc && !(getComputedStyle(sc).overflowY === 'auto' || getComputedStyle(sc).overflowY === 'scroll')) sc = sc.parentElement
    if (sc) sc.scrollTop = y
  }, y, marker)
  await new Promise(r => setTimeout(r, 700))
}
async function overflowAudit(screenName) {
  const res = await page.evaluate(() => {
    const bad = []
    document.querySelectorAll('body *').forEach(e => {
      const r = e.getBoundingClientRect()
      const t = (e.textContent || '').trim()
      if (!t || r.width === 0 || r.height === 0) return
      if (r.left >= 0 && r.left < 390 && r.right > 391.5 && r.top >= -200 && r.top < window.innerHeight + 200) {
        bad.push({ tag: e.tagName, left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), text: t.slice(0, 45) })
      }
    })
    return bad.slice(0, 12)
  })
  console.log('OVERFLOW', screenName, JSON.stringify(res))
}

// --- STATS mid/bottom (donut legend fix) ---
await clickEl('Stats', { last: true })
await scrollTo(750, 'Analytics Dashboard'); await shot('10-stats-mid')
await scrollTo(1500, 'Analytics Dashboard'); await shot('10b-stats-bottom')
await scrollTo(0, 'Analytics Dashboard')
console.log('ASSERT 8,940:', await hasText('8,940'), '| 24 books centre:', await hasText('24'), '| Fiction 11 books:', await hasText('11 books'))

// --- LIBRARY -> DETAIL -> READING (hero) -> READER p1/p10 ---
await clickEl('My Library', { last: true })
await clickIn('Project Hail Mary', 'My Shelves & Lists')
await shot('11-detail-phm')
await clickEl('Start Reading')
await shot('12-reading-phm')
await overflowAudit('reading')
console.log('ASSERT 42 minutes today:', await hasText('42 minutes today'), '| 45% ring:', await hasText('45%'))
await scrollTo(350, 'Currently Reading')
await clickEl('Read Now · Free Ebook')
await shot('13-reader-p1')
console.log('ASSERT sample label:', await hasText('Sample reader'), '| p1 text:', await hasText('CREW STATUS UNKNOWN'))
for (let i = 0; i < 9; i++) await clickEl('Next Page →')
await shot('13b-reader-p10')
console.log('ASSERT p10 text (Pip):', await hasText('Pip'), '| End of sample:', await hasText('End of sample'))

// --- back to PROFILE, wrap buttons, midnight-green theme ---
await clickEl('← Close reader')
await clickEl('← Back')
await clickEl('← Back')
await clickEl('Profile', { last: true })
await scrollTo(450, 'Your 2026 in Books')
await shot('14-profile-wrap')
await clickEl('Save My Wrap')
await new Promise(r => setTimeout(r, 1500))
await clickEl('Export Image')
await new Promise(r => setTimeout(r, 2500))
await shot('14b-profile-wrap-done')
console.log('DOWNLOADS:', JSON.stringify(fs.readdirSync(DL)))
await scrollTo(900, 'Your 2026 in Books')
await shot('14c-profile-themes')
await clickIn('3. Dark Midnight Green', 'Themes — pick your room')
console.log('ASSERT midnight-green selected:', await hasText('✓ Selected'))
await clickEl('Home', { last: true })
await scrollTo(0, 'Good evening,')
await shot('15-home-midnight-green')
await scrollTo(2000, 'Good evening,')
await shot('15b-home-midnight-green-bottom')
const probe = await page.evaluate(() => {
  const out = []
  for (const y of [700, 750, 780, 800]) {
    const el = document.elementFromPoint(195, y)
    if (!el) { out.push({ y, el: null }); continue }
    const cs = getComputedStyle(el)
    out.push({ y, tag: el.tagName, bg: cs.backgroundColor, text: (el.textContent || '').trim().slice(0, 30) })
  }
  const imgs = [...document.querySelectorAll('img')].map(i => { const r = i.getBoundingClientRect(); return { src: (i.src || '').split('/').pop().slice(0, 44), top: Math.round(r.top), h: Math.round(r.height) } }).slice(0, 3)
  return { probe: out, imgs }
})
console.log('BAND PROBE', JSON.stringify(probe))
console.log('ERRORS:', JSON.stringify(errors))
await browser.close()
