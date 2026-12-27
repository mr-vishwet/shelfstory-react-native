import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const OUT = 'checks-final-compare'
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
await page.goto('http://127.0.0.1:4174/', { waitUntil: 'networkidle0', timeout: 60000 })
await new Promise(r => setTimeout(r, 4000))

// RN Web ScrollView scrolls an inner div, not window. Find the visible scroller.
async function scrollerInfo() {
  return page.evaluate(() => {
    const divs = [...document.querySelectorAll('div')].filter(d => {
      const s = getComputedStyle(d)
      return (s.overflowY === 'auto' || s.overflowY === 'scroll') && d.scrollHeight > d.clientHeight + 20
    })
    return divs.map(d => { const r = d.getBoundingClientRect(); return { sh: d.scrollHeight, ch: d.clientHeight, top: r.top, left: r.left, w: r.width } })
  })
}
async function scrollTo(y) {
  await page.evaluate((y) => {
    const divs = [...document.querySelectorAll('div')].filter(d => {
      const s = getComputedStyle(d)
      return (s.overflowY === 'auto' || s.overflowY === 'scroll') && d.scrollHeight > d.clientHeight + 20
    })
    // pick the one covering most of the viewport
    divs.sort((a, b) => b.clientHeight - a.clientHeight)
    if (divs[0]) divs[0].scrollTop = y
  }, y)
  await new Promise(r => setTimeout(r, 700))
}
async function shot(name) {
  await page.screenshot({ path: `${OUT}/${name}.png` })
  console.log('SHOT', name)
}
// real mouse click at centre of first visible leaf element with exact text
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
    // text of the on-screen (non-translated) screen: elements with rect inside viewport
    const seen = []
    document.querySelectorAll('div,span').forEach(e => {
      if (e.children.length) return
      const t = (e.textContent || '').trim()
      if (!t) return
      const r = e.getBoundingClientRect()
      if (r.top >= 0 && r.top < window.innerHeight && r.left >= 0 && r.left < window.innerWidth) seen.push(t)
    })
    return seen.slice(0, 40).join(' | ')
  })
}

console.log('scroller home:', JSON.stringify(await scrollerInfo()))

// --- HOME shelf grid (below fold) ---
await scrollTo(600); await shot('01b-home-shelf-mid')
await scrollTo(1200); await shot('01c-home-shelf-bottom')
await scrollTo(0)

// --- LIBRARY -> DETAIL PHM via real tap on the row ---
await tapText('My Library')
console.log('now:', await visibleText())
await tapText('Project Hail Mary')
console.log('now:', await visibleText())
await shot('03b-detail-phm')
await tapText('Start Reading')
console.log('now:', await visibleText())
await shot('04b-reading-phm')
await tapText('Read Now · Free Ebook')
console.log('now:', await visibleText())
await shot('04c-reader-phm')
await tapText('Next Page →')
await shot('04d-reader-phm-p2')
await tapText('▶ Start Timer')
await new Promise(r => setTimeout(r, 3000))
await shot('04e-reader-phm-timer')

// back to tabs: Close reader -> back to Reading -> Back -> Detail -> Back -> Library -> Home tab
await tapText('← Close reader')
await tapText('← Back')
await tapText('← Back')
await tapText('Home')

// --- STATS below fold ---
await tapText('Stats')
console.log('scroller stats:', JSON.stringify(await scrollerInfo()))
await scrollTo(700); await shot('05b-stats-mid')
await scrollTo(1400); await shot('05c-stats-bottom')
await scrollTo(0)

// --- PROFILE themes section ---
await tapText('Profile')
console.log('scroller profile:', JSON.stringify(await scrollerInfo()))
await scrollTo(900); await shot('08b-profile-themes')
await scrollTo(1600); await shot('08c-profile-bottom')
await scrollTo(0)

// --- overflow audit on Home + AddBook ---
await tapText('Home')
const ov = await page.evaluate(() => {
  const bad = []
  document.querySelectorAll('div,span,img,input').forEach(e => {
    const r = e.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) return
    // visible on-screen only: left within viewport, right past 391
    if (r.left >= -1 && r.left < 390 && r.right > 391.5) {
      const t = (e.textContent || '').trim().slice(0, 40)
      bad.push({ tag: e.tagName, cls: (e.className || '').toString().slice(0, 30), right: Math.round(r.right), text: t })
    }
  })
  return bad.slice(0, 15)
})
console.log('OVERFLOW home:', JSON.stringify(ov, null, 1))

console.log('ERRORS:', JSON.stringify(errors.slice(0, 10)))
await browser.close()
