import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const OUT = 'checks-final-compare'
fs.mkdirSync(OUT, { recursive: true })
const browser = await puppeteer.launch({
  executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`,
  headless: true, args: ['--no-sandbox', '--disable-gpu'],
})
const page = await browser.newPage()
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 })
const errors = []
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', e => errors.push(String(e)))
page.on('requestfailed', r => errors.push('REQFAIL ' + r.url() + ' ' + (r.failure()?.errorText || '')))

await page.goto('http://127.0.0.1:4174/', { waitUntil: 'networkidle0', timeout: 60000 })
await new Promise(r => setTimeout(r, 4000))

async function text() { return (await page.evaluate(() => document.body.innerText.slice(0, 600))).replace(/\n+/g, ' | ') }
async function overflow() {
  return page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, bw: document.body.scrollWidth }))
}
async function shot(name, full = false) {
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full })
  console.log('SHOT', name, 'overflow=', JSON.stringify(await overflow()), 'text=', await text())
}
async function scrollTop() { await page.evaluate(() => window.scrollTo(0, 0)); await new Promise(r => setTimeout(r, 400)) }
// click the LAST element whose own trimmed text equals label (tab bar is at DOM end); fallback: includes
async function clickText(label, { includes = false } = {}) {
  const ok = await page.evaluate((label, includes) => {
    const els = [...document.querySelectorAll('div,span,a,button')].filter(e => {
      const t = (e.textContent || '').trim()
      if (!t) return false
      if (includes) return t === label || t.startsWith(label)
      return t === label
    })
    // prefer deepest (fewest children) then last in DOM
    els.sort((a, b) => a.querySelectorAll('*').length - b.querySelectorAll('*').length || 1)
    const el = els[els.length - 1]
    if (!el) return false
    el.click()
    return true
  }, label, includes)
  console.log('CLICK', JSON.stringify(label), '->', ok)
  await new Promise(r => setTimeout(r, 1200))
  return ok
}
async function clickTextIn(label, containerText) {
  // click element with text label inside the scrollable screen (first match)
  const ok = await page.evaluate((label) => {
    const els = [...document.querySelectorAll('div,span')].filter(e => (e.textContent || '').trim() === label && e.children.length === 0)
    const el = els[0]
    if (!el) return false
    el.click(); return true
  }, label)
  console.log('CLICK-IN', JSON.stringify(label), '->', ok)
  await new Promise(r => setTimeout(r, 1200))
  return ok
}

// 1. Home (default theme = mahogany)
await scrollTop()
await shot('01-home-mahogany')
await shot('01-home-mahogany-full', true)

// 2. Add Book from Home
await clickText('+ Add Book')
await scrollTop()
await shot('02-add-book')
await shot('02-add-book-full', true)

// 3. Manual Entry (from Add Book)
await clickText('Manual Entry')
await scrollTop()
await shot('09-manual-entry-top')
await shot('09-manual-entry-full', true)

// Cover finder: type a title then Find covers online
try {
  const typed = await page.evaluate(() => {
    const inp = [...document.querySelectorAll('input')].find(i => (i.placeholder || '').includes('Book title'))
    if (!inp) return false
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(inp, 'Dune')
    inp.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  })
  console.log('TYPE title Dune ->', typed)
  await new Promise(r => setTimeout(r, 500))
  await clickText('Find covers online')
  await new Promise(r => setTimeout(r, 6000))
  await shot('10-cover-finder-dune')
  await clickText('View more')
  await new Promise(r => setTimeout(r, 800))
  await shot('10b-cover-finder-viewmore')
} catch (e) { console.log('cover finder error', String(e)) }

// 4. Library tab -> Detail (Midnight Library)
await clickText('My Library')
await scrollTop()
await shot('07-shelves')
await shot('07-shelves-full', true)
await clickTextIn('The Midnight Library')
await scrollTop()
await shot('03-detail-midnight-library')
await shot('03-detail-midnight-library-full', true)

// 5. Reading (paperback log) from Detail
await clickText('Log Paperback Progress')
await scrollTop()
await shot('04-reading-log-midnight-library')
await shot('04-reading-log-midnight-library-full', true)

// Reader via PHM: back to Detail of PHM. Go Home, tap PHM in shelf grid
await page.evaluate(() => window.scrollTo(0, 0))
await clickText('Home')
await new Promise(r => setTimeout(r, 800))
await clickTextIn('Project Hail Mary')
await new Promise(r => setTimeout(r, 800))
await shot('03b-detail-phm')
await clickText('Start Reading')
await scrollTop()
await shot('04b-reading-phm')
await clickText('Read Now · Free Ebook')
await scrollTop()
await shot('04c-reader-phm')
await shot('04c-reader-phm-full', true)

// 6. Stats tab
await clickText('Stats')
await scrollTop()
await shot('05-stats')
await shot('05-stats-full', true)

// 7. Shuffle tab (unrevealed then revealed)
await clickText('Shuffle')
await scrollTop()
await shot('06-shuffle-unrevealed')
await clickText('Shuffle My TBR')
await scrollTop()
await shot('06b-shuffle-revealed-dune')
await shot('06b-shuffle-revealed-dune-full', true)

// 8. Profile tab
await clickText('Profile')
await scrollTop()
await shot('08-profile')
await shot('08-profile-full', true)

// 9. Themes: on Profile, click each theme row, then Home screenshot
const themes = ['Dark Mahogany Fireplace', 'Dark Grand Academia', 'Dark Midnight Green', 'Light Sunlit Cream', 'Light Cozy Garden']
const slugs = ['mahogany', 'academia', 'midnight-green', 'sunlit', 'garden']
for (let i = 0; i < themes.length; i++) {
  await clickText('Profile')
  await new Promise(r => setTimeout(r, 600))
  // scroll profile to themes section
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await new Promise(r => setTimeout(r, 600))
  const ok = await page.evaluate((name) => {
    const els = [...document.querySelectorAll('div,span')].filter(e => (e.textContent || '').includes(name) && e.children.length <= 2)
    const el = els[els.length - 1]
    if (!el) return false
    let n = el; for (let d = 0; d < 4 && n; d++) { n.click(); n = n.parentElement }
    return true
  }, themes[i])
  console.log('THEME CLICK', themes[i], '->', ok)
  await new Promise(r => setTimeout(r, 1000))
  await clickText('Home')
  await scrollTop()
  await shot(`theme-home-${slugs[i]}`)
}

console.log('ERRORS:', JSON.stringify(errors.slice(0, 20), null, 1))
await browser.close()
