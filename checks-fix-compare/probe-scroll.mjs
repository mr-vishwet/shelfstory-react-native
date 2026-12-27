import puppeteer from 'puppeteer-core'
const browser = await puppeteer.launch({ executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`, headless: true, args: ['--no-sandbox','--disable-gpu'] })
const page = await browser.newPage()
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 })
await page.goto('http://127.0.0.1:4174/', { waitUntil: 'networkidle0', timeout: 60000 })
await new Promise(r => setTimeout(r, 4000))
async function tapText(label) {
  const pt = await page.evaluate((label) => {
    const els = [...document.querySelectorAll('div,span')].filter(e => e.children.length===0 && (e.textContent||'').trim()===label)
    const vis = els.map(e=>{const r=e.getBoundingClientRect(); return {r, ok: r.width>0&&r.height>0&&r.top>=0&&r.top<innerHeight}}).find(x=>x.ok)
    if(!vis) return null
    return {x: vis.r.left+vis.r.width/2, y: vis.r.top+vis.r.height/2}
  }, label)
  if(!pt) return false
  await page.mouse.click(pt.x, pt.y); await new Promise(r=>setTimeout(r,1200)); return true
}
console.log('tap stats', await tapText('Stats'))
const info = await page.evaluate(() => {
  const out=[]
  document.querySelectorAll('div').forEach(d=>{
    const s=getComputedStyle(d)
    if((s.overflowY==='auto'||s.overflowY==='scroll') && d.scrollHeight>d.clientHeight+20){
      const r=d.getBoundingClientRect()
      out.push({sh:d.scrollHeight, ch:d.clientHeight, top:Math.round(r.top), left:Math.round(r.left), w:Math.round(r.width), cls:(d.className||'').toString().slice(0,40)})
    }
  })
  return out
})
console.log('SCROLLERS', JSON.stringify(info))
// try scrolling the LAST candidate (innermost, usually the screen ScrollView) and the FIRST
const res = await page.evaluate(() => {
  const divs=[...document.querySelectorAll('div')].filter(d=>{const s=getComputedStyle(d); return (s.overflowY==='auto'||s.overflowY==='scroll')&&d.scrollHeight>d.clientHeight+20})
  const tried=[]
  for(const d of divs){ d.scrollTop=700; tried.push(d.scrollTop) }
  return tried
})
console.log('SCROLLTOPS after set 700:', JSON.stringify(res))
await new Promise(r=>setTimeout(r,700))
await page.screenshot({ path: 'checks-fix-compare/probe-scroll.png' })
console.log('window.scrollY', await page.evaluate(()=>window.scrollY))
await browser.close()
