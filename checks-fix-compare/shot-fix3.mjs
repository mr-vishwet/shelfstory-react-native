import puppeteer from 'puppeteer-core'
const browser = await puppeteer.launch({ executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`, headless: true, args: ['--no-sandbox','--disable-gpu'] })
const page = await browser.newPage()
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 })
const errors = []
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', e => errors.push(String(e)))
await page.goto('http://127.0.0.1:4174/', { waitUntil: 'networkidle0', timeout: 60000 })
await new Promise(r => setTimeout(r, 4000))
async function clickEl(label, { last = false } = {}) {
  const ok = await page.evaluate((label, last) => {
    const els = [...document.querySelectorAll('div,span')].filter(e => e.children.length === 0 && (e.textContent || '').trim() === label)
    if (!els.length) return false
    ;(last ? els[els.length-1] : els[0]).click(); return true
  }, label, last)
  console.log('CLICK', label, '->', ok); await new Promise(r => setTimeout(r, 1300)); return ok
}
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
await clickEl('Profile', { last: true })
await scrollTo(1000, 'Your 2026 in Books')
await page.evaluate(() => {
  const mark = [...document.querySelectorAll('div,span')].find(e => e.children.length === 0 && (e.textContent || '').trim() === 'Themes — pick your room')
  let sc = mark; while (sc && !(getComputedStyle(sc).overflowY === 'auto')) sc = sc.parentElement
  const el = [...sc.querySelectorAll('div,span')].find(e => e.children.length === 0 && (e.textContent || '').trim() === '3. Dark Midnight Green')
  if (el) el.click()
})
await new Promise(r => setTimeout(r, 1300))
await clickEl('Home', { last: true })
await scrollTo(2000, 'Aditya')
await page.screenshot({ path: 'checks-fix-compare/15c-home-midnight-green-scrolled.png' })
console.log('SHOT 15c done, ERRORS:', JSON.stringify(errors))
await browser.close()
