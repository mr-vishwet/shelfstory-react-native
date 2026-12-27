import puppeteer from 'puppeteer-core'
const OUT = 'checks-final-compare'
const browser = await puppeteer.launch({
  executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`,
  headless: true, args: ['--no-sandbox', '--disable-gpu'],
})
const page = await browser.newPage()
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 })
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
// go to Profile, scroll themes into view, tap midnight-green row
await tapText('Profile')
await page.evaluate(() => {
  const el = [...document.querySelectorAll('div,span')].find(e => e.children.length === 0 && (e.textContent || '').includes('Dark Midnight Green'))
  if (el) el.scrollIntoView({ block: 'center' })
})
await new Promise(r => setTimeout(r, 600))
await tapText('3. Dark Midnight Green')
await tapText('Home')
// scroll home down a little so the shelf heading sits mid-screen
await page.mouse.move(195, 400)
for (let i = 0; i < 2; i++) { await page.mouse.wheel({ deltaY: 500 }); await new Promise(r => setTimeout(r, 400)) }
await shot('band-probe-midnight-shelf')
// what is at the light band? probe pixels via elementFromPoint at y just below TBR card
const probe = await page.evaluate(() => {
  const out = []
  for (const y of [700, 750, 800]) {
    const el = document.elementFromPoint(195, y)
    if (!el) { out.push({ y, el: null }); continue }
    const cs = getComputedStyle(el)
    out.push({ y, tag: el.tagName, bg: cs.backgroundColor, cls: (el.className || '').toString().slice(0, 60), text: (el.textContent || '').trim().slice(0, 40) })
  }
  return out
})
console.log('PROBE', JSON.stringify(probe, null, 1))
// also: what is the background image element's rect on Home?
const bg = await page.evaluate(() => {
  const imgs = [...document.querySelectorAll('img')].map(i => { const r = i.getBoundingClientRect(); return { src: (i.src || '').split('/').pop().slice(0, 40), left: Math.round(r.left), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) } })
  return imgs.slice(0, 6)
})
console.log('IMGS', JSON.stringify(bg))
await browser.close()
