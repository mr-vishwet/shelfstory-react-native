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
  console.log('TAP', JSON.stringify(label), '->', JSON.stringify(pt))
  if (!pt) return false
  await page.mouse.click(pt.x, pt.y)
  await new Promise(r => setTimeout(r, 1300))
  return true
}
async function head() {
  return page.evaluate(() => {
    const out = []
    document.querySelectorAll('div,span').forEach(e => {
      if (e.children.length) return
      const t = (e.textContent || '').trim()
      if (!t) return
      const r = e.getBoundingClientRect()
      if (r.top >= 0 && r.top < 120 && r.left >= 0 && r.left < window.innerWidth) out.push(t)
    })
    return out.slice(0, 8).join(' | ')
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

// --- STATS below fold ---
await tapText('Stats')
console.log('stats head:', await head())
await scrollTo(650); await shot('05b-stats-mid')
await scrollTo(1300); await shot('05c-stats-bottom')
await scrollTo(0)
await overflowAudit('stats-top')

// --- PROFILE themes section ---
await tapText('Profile')
console.log('profile head:', await head())
await scrollTo(850); await shot('08b-profile-themes')
await scrollTo(1500); await shot('08c-profile-bottom')
await scrollTo(0)
await overflowAudit('profile-top')

// --- HOME shelf grid (already have 01b/01c from run2, re-verify + overflow) ---
await tapText('Home')
await scrollTo(600); await shot('01b-home-shelf-mid')
await scrollTo(1250); await shot('01c-home-shelf-bottom')
await scrollTo(0)
await overflowAudit('home-top')

// --- ADD BOOK overflow audit ---
await tapText('+ Add Book')
await overflowAudit('addbook-top')

// --- COVER FINDER retry ---
await tapText('Manual Entry')
await scrollTo(1200)
const typed = await page.evaluate(() => {
  const inp = [...document.querySelectorAll('input')].find(i => (i.placeholder || '').includes('Book title'))
  if (!inp) return 'no-input'
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(inp, 'Dune')
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  return 'typed'
})
console.log('coverfinder type:', typed)
await new Promise(r => setTimeout(r, 400))
await tapText('Find covers online')
await new Promise(r => setTimeout(r, 8000))
console.log('coverfinder head:', await head())
await scrollTo(1600); await shot('10-cover-finder-dune')
console.log('ERRORS:', JSON.stringify(errors.slice(0, 10)))
await browser.close()
