import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
fs.mkdirSync('checks', { recursive: true })
const browser = await puppeteer.launch({ executablePath: `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`, headless: true, args: ['--no-sandbox', '--disable-gpu'] })
const page = await browser.newPage()
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 })
const errors = []
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', e => errors.push(String(e)))
await page.goto('http://127.0.0.1:4174/', { waitUntil: 'networkidle0', timeout: 60000 })
await new Promise(r => setTimeout(r, 5000))
await page.screenshot({ path: 'checks/01-home-mobile-web.png' })
console.log('errors:', JSON.stringify(errors.slice(0, 8)))
console.log('text:', (await page.evaluate(() => document.body.innerText.slice(0, 400))))
await browser.close()
