import puppeteer from 'puppeteer-core'
const OUT = 'checks-final-compare'
const browser = await puppeteer.launch({
  executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`,
  headless: true, args: ['--no-sandbox', '--disable-gpu'],
})
const page = await browser.newPage()
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 })
const errors = []
page.on('pageerror', e => errors.push(String(e)))
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
await page.goto('http://127.0.0.1:4174/', { waitUntil: 'networkidle0', timeout: 60000 })
await new Promise(r => setTimeout(r, 4000))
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

// STATS below fold via wheel
await tapText('Stats')
await wheel(2); await shot('05b-stats-mid')
await wheel(3); await shot('05c-stats-bottom')

// PROFILE themes via scrollIntoView on the Themes heading
await tapText('Profile')
console.log('themes heading found:', await scrollIntoViewText('Themes — pick your room'))
await new Promise(r => setTimeout(r, 600))
await shot('08b-profile-themes')
await wheel(2); await shot('08c-profile-bottom')

// READING screen overflow probe: go to Detail ML -> Log Paperback Progress, then list wide elements with their ancestors' transforms
await tapText('My Library')
await tapText('The Midnight Library')
await tapText('Log Paperback Progress')
const wide = await page.evaluate(() => {
  const out = []
  document.querySelectorAll('body *').forEach(e => {
    const r = e.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) return
    if (r.left >= 0 && r.left < 390 && r.right > 391.5 && r.top >= 0 && r.top < window.innerHeight) {
      let p = e.parentElement, chain = []
      while (p && chain.length < 3) { const cs = getComputedStyle(p); chain.push((p.tagName) + ':' + (cs.transform || 'none').slice(0, 40)); p = p.parentElement }
      out.push({ tag: e.tagName, left: Math.round(r.left), right: Math.round(r.right), text: (e.textContent || '').trim().slice(0, 40), chain })
    }
  })
  return out.slice(0, 10)
})
console.log('WIDE reading:', JSON.stringify(wide, null, 1))
console.log('docSW:', await page.evaluate(() => document.documentElement.scrollWidth))
console.log('ERRORS:', JSON.stringify(errors.slice(0, 6)))
await browser.close()
