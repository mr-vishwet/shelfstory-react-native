import puppeteer from 'puppeteer-core'
const browser = await puppeteer.launch({ executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`, headless: true, args: ['--no-sandbox','--disable-gpu'] })
const page = await browser.newPage()
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 })
const errors = []
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', e => errors.push(String(e)))
const client = await page.createCDPSession()
await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: `${process.cwd()}/checks-fix-compare/downloads` })
await page.goto('http://127.0.0.1:4174/', { waitUntil: 'networkidle0', timeout: 60000 })
await new Promise(r => setTimeout(r, 4000))
await page.evaluate(() => {
  const els = [...document.querySelectorAll('div,span')].filter(e => e.children.length === 0 && (e.textContent || '').trim() === 'Profile')
  els[els.length - 1].click()
})
await new Promise(r => setTimeout(r, 1500))
await page.evaluate(() => {
  const mark = [...document.querySelectorAll('div,span')].find(e => e.children.length === 0 && (e.textContent || '').trim() === 'Your 2026 in Books')
  let sc = mark; while (sc && !(getComputedStyle(sc).overflowY === 'auto')) sc = sc.parentElement
  if (sc) sc.scrollTop = 450
  const el = [...document.querySelectorAll('div,span')].find(e => e.children.length === 0 && (e.textContent || '').trim() === 'Export Image')
  if (el) el.click()
})
await new Promise(r => setTimeout(r, 2500))
console.log('ERRORS:', JSON.stringify(errors))
await browser.close()
