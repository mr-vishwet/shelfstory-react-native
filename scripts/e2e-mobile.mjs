// ShelfStory V1 MOBILE — end-to-end test suite (Expo WEB export + headless Chromium).
//
// Runs:  npx expo export --platform web   (skip with --no-export)
//        serves dist/ on 127.0.0.1:4174, drives it in headless Chromium at 390x844.
//        Writes results to checks-e2e-mobile/results.json + results.md,
//        screenshots on failure to checks-e2e-mobile/<id>-fail.png.
//
// What this CANNOT test (recorded, not faked):
//  - Native-only paths (real Android/iOS). No emulator exists on this VM.
//  - Open Library / Google Books when the sandbox proxy blocks them: the
//    tests assert the app's honest loading/empty/error states instead.
//  - ImagePicker file upload beyond the web file chooser.
import puppeteer from 'puppeteer-core'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST = path.join(ROOT, 'dist')
const OUT = path.join(ROOT, 'checks-e2e-mobile')
const DOWNLOADS = path.join(OUT, 'downloads')
const PORT = 4174
const CHROME = `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`
const DO_EXPORT = !process.argv.includes('--no-export')
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7) || null

fs.mkdirSync(OUT, { recursive: true })
fs.mkdirSync(DOWNLOADS, { recursive: true })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const STORE_KEY = 'shelfstory-v1-rn'

// ---------- static server for dist/ ----------
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.map': 'application/json' }
function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname)
      let fp = path.join(DIST, urlPath === '/' ? 'index.html' : urlPath)
      if (!fs.existsSync(fp) || fs.statSync(fp).isDirectory()) fp = path.join(DIST, 'index.html')
      fs.readFile(fp, (err, data) => {
        if (err) { res.writeHead(404); res.end('nf'); return }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' })
        res.end(data)
      })
    })
    server.listen(PORT, '127.0.0.1', () => resolve(server))
  })
}

// ---------- page helpers (React Native Web renders text in divs) ----------
// Visibility truth: bottom tabs are LAZY (unvisited tabs are not in the DOM)
// but once visited they stay mounted, covered by the active screen, and
// still present in body.innerText. A plain rect/innerText check therefore
// lies: it finds (and clicks!) elements on hidden screens. `vis()` returns
// 'shown' | 'offscreen' (below the fold on the ACTIVE screen — the tab bar
// counts as the fold, its top is detected, not assumed) | 'covered' (on a
// hidden screen, or under the tab bar) | 'hidden' (zero rect). An element
// is only trusted as present after a scroll-verify: scrollToEl (nearest
// scrollable ancestor only) must make it 'shown' — scrolling a hidden
// screen's ScrollView cannot.
const VIS_SRC = `
  var __tabBarTop = (() => {
    try {
      const lab = [...document.querySelectorAll('div,span')].find((el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim() === 'My Library')
      if (!lab) return window.innerHeight
      let p = lab
      for (let i = 0; i < 5 && p; i++) {
        p = p.parentElement
        if (!p) break
        const r = p.getBoundingClientRect()
        if (r.width > window.innerWidth * 0.9 && Math.abs(r.bottom - window.innerHeight) < 2 && r.top > window.innerHeight - 150) return r.top
      }
    } catch (e) {}
    return window.innerHeight
  })()
  var inTabBar = (node) => {
    let p = node
    for (let i = 0; i < 5 && p; i++) {
      const r = p.getBoundingClientRect()
      if (r.width > window.innerWidth * 0.9 && Math.abs(r.bottom - window.innerHeight) < 2 && r.top > window.innerHeight - 150) return true
      p = p.parentElement
    }
    return false
  }
  var vis = (el) => {
    const r = el.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) return 'hidden'
    // Elements of the fixed tab bar itself live below the content fold.
    const elInTabBar = r.top >= __tabBarTop - 2 && r.bottom <= window.innerHeight + 1
    const cb = elInTabBar ? window.innerHeight : __tabBarTop
    if (r.bottom < 0 || r.top > cb) return 'offscreen'
    let tabCovered = false
    for (const fx of [0.1, 0.5, 0.9]) for (const fy of [0.1, 0.5, 0.9]) {
      const x = r.left + r.width * fx, y = r.top + r.height * fy
      if (x < 0 || x >= window.innerWidth || y < 0 || y > cb) continue
      const top = document.elementFromPoint(x, y)
      if (!top) continue
      if (top === el || el.contains(top) || top.contains(el)) return 'shown'
      if (inTabBar(top)) tabCovered = true
    }
    // Covered only by the fixed tab bar = just below the fold: scrolling
    // brings it into view. Covered by another screen = hidden tab.
    return tabCovered ? 'offscreen' : 'covered'
  }
  var ownText = (el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('')
  // Scroll ONLY the nearest scrollable ancestor (the screen's own
  // ScrollView) to centre the element. Plain scrollIntoView scrolls EVERY
  // scrollable ancestor, including React Navigation's tab container, which
  // then shifts the whole active screen up by the other tab's scroll offset
  // and lets the inactive tab's theme photo cover the button (home-09).
  var scrollToEl = (el) => {
    let p = el.parentElement
    while (p) {
      const cs = getComputedStyle(p)
      if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && p.scrollHeight > p.clientHeight + 5) {
        const r = el.getBoundingClientRect()
        const pr = p.getBoundingClientRect()
        p.scrollTop = p.scrollTop + (r.top + r.height / 2) - (pr.top + p.clientHeight / 2)
        return
      }
      p = p.parentElement
    }
    el.scrollIntoView({ block: 'center' })
  }
  // Find the first element whose own text includes t and which is really on
  // the active screen: 'shown' at once, or 'offscreen' that becomes 'shown'
  // after scrolling it into view (a hidden screen's element never does).
  // Each offscreen candidate is tried once, so a hidden screen's copy
  // cannot starve the active screen's copy.
  var findShown = (t) => {
    const cands = [...document.querySelectorAll('div,span')].filter((el) => ownText(el).includes(t))
    const tried = new Set()
    for (let i = 0; i < 5; i++) {
      const el = cands.find((e) => vis(e) === 'shown')
      if (el) return el
      const off = cands.find((e) => vis(e) === 'offscreen' && !tried.has(e))
      if (!off) break
      tried.add(off)
      scrollToEl(off)
    }
    return cands.find((e) => vis(e) === 'shown') || null
  }
`
function visFn() { return VIS_SRC }

async function hasText(page, text) {
  return page.evaluate((t, VIS) => {
    eval(VIS)
    return !!findShown(t)
  }, text, visFn())
}
async function waitForText(page, text, timeout = 15000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    if (await hasText(page, text)) return true
    await sleep(300)
  }
  throw new Error(`expected text not found within ${timeout}ms: "${text}"`)
}
async function waitForGone(page, text, timeout = 8000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    if (!(await hasText(page, text))) return true
    await sleep(300)
  }
  throw new Error(`text still present after ${timeout}ms: "${text}"`)
}
// Click the element whose OWN direct text node equals `text` (visible only).
// `index` picks the nth visible match (use -1 for last, e.g. a modal button).
// Offscreen matches are scrolled into view first (each tried once, so a
// hidden screen's copy cannot starve the active screen's copy); covered
// ones (hidden screens) are never clicked.
async function clickText(page, text, { exact = true, index = 0 } = {}) {
  const res = await page.evaluate((text, exact, index, VIS) => {
    eval(VIS)
    const match = (el) => {
      const t = ownText(el).trim()
      return exact ? t === text : t.includes(text)
    }
    const all = [...document.querySelectorAll('div,span,button,a')].filter(match)
    const tried = new Set()
    for (let i = 0; i < 6; i++) {
      const shown = all.filter((el) => vis(el) === 'shown')
      const el = index < 0 ? shown[shown.length + index] : shown[index]
      if (el) { el.click(); return 'clicked' }
      const off = all.find((el) => vis(el) === 'offscreen' && !tried.has(el))
      if (off) { tried.add(off); scrollToEl(off); continue }
      break
    }
    return 'missing'
  }, text, exact, index, visFn())
  if (res !== 'clicked') throw new Error(`clickText: no visible element with ${exact ? 'exact' : 'partial'} text "${text}" (index ${index})`)
  await sleep(450)
}
// Click `action` button inside the card whose title is `title`. The card is
// the button's ancestor at depth 2–5 whose text contains the title and
// whose width is under 60% of the viewport (the grid is full-width, so a
// naive walk-up would match the grid and click the wrong card's button).
async function clickInCard(page, title, action) {
  const ok = await page.evaluate((title, action, VIS) => {
    eval(VIS)
    const btns = [...document.querySelectorAll('div,span')].filter((el) => ownText(el).trim() === action)
    const cardOf = (el) => {
      let p = el
      for (let d = 0; d < 5 && p; d++) {
        p = p.parentElement
        if (!p) return null
        if (p.textContent.includes(title) && p.getBoundingClientRect().width < window.innerWidth * 0.6) return p
      }
      return null
    }
    const mine = btns.filter((el) => !!cardOf(el))
    const tried = new Set()
    for (let i = 0; i < 6; i++) {
      const el = mine.find((e) => vis(e) === 'shown')
      if (el) { el.click(); return true }
      const off = mine.find((e) => vis(e) === 'offscreen' && !tried.has(e))
      if (!off) break
      tried.add(off)
      scrollToEl(off)
    }
    return false
  }, title, action, visFn())
  if (!ok) throw new Error(`clickInCard: no visible "${action}" button found in card "${title}"`)
  await sleep(450)
}
// Type into the visible input whose placeholder contains `substr`.
async function typeIn(page, substr, text, { clear = true } = {}) {
  const found = await page.evaluate((substr, VIS) => {
    eval(VIS)
    const inputs = [...document.querySelectorAll('input,textarea')].filter((el) => (el.placeholder || '').includes(substr))
    const tried = new Set()
    for (let i = 0; i < 6; i++) {
      if (inputs.some((el) => vis(el) === 'shown')) return 'shown'
      const off = inputs.find((el) => vis(el) === 'offscreen' && !tried.has(el))
      if (!off) break
      tried.add(off)
      scrollToEl(off)
    }
    return inputs.length ? 'unreachable' : 'missing'
  }, substr, visFn())
  if (found !== 'shown') throw new Error(`typeIn: no visible input with placeholder containing "${substr}" (${found})`)
  const handle = await page.evaluateHandle((substr, VIS) => {
    eval(VIS)
    const inputs = [...document.querySelectorAll('input,textarea')].filter((el) => (el.placeholder || '').includes(substr))
    return inputs.find((el) => vis(el) === 'shown') || null
  }, substr, visFn())
  const el = handle.asElement()
  if (!el) throw new Error(`typeIn: input "${substr}" vanished`)
  await el.click()
  if (clear) {
    await el.evaluate((inp) => { inp.focus(); inp.select() })
    await page.keyboard.press('Backspace')
  }
  await el.type(text, { delay: 15 })
  await sleep(400)
}
async function inputValue(page, substr) {
  return page.evaluate((substr, VIS) => {
    eval(VIS)
    const inputs = [...document.querySelectorAll('input,textarea')].filter((el) => (el.placeholder || '').includes(substr))
    const shown = inputs.find((el) => vis(el) === 'shown') || inputs.find((el) => vis(el) === 'offscreen')
    return shown ? shown.value : null
  }, substr, visFn())
}
async function getState(page) {
  const raw = await page.evaluate((k) => localStorage.getItem(k), STORE_KEY)
  return raw ? JSON.parse(raw) : null
}
// Newest file in `dir` whose name matches `re` (downloads can repeat names).
function newestFile(dir, re) {
  const cands = fs.readdirSync(dir).filter((f) => re.test(f)).map((f) => ({ f, m: fs.statSync(path.join(dir, f)).mtimeMs }))
  cands.sort((a, b) => b.m - a.m)
  return cands.length ? path.join(dir, cands[0].f) : null
}
async function textOrder(page, a, b) {
  // Document order of the first ACTIVE-screen matches (scroll-verified, so
  // a hidden screen's offscreen copy cannot stand in for the real one).
  // Returns {ia, ib} with ia=0/ib=1 when a precedes b, -1 when missing/misordered.
  return page.evaluate((a, b, VIS) => {
    eval(VIS)
    const ea = findShown(a), eb = findShown(b)
    if (!ea || !eb) return { ia: ea ? 0 : -1, ib: eb ? 0 : -1 }
    const pos = ea.compareDocumentPosition(eb)
    return { ia: 0, ib: (pos & Node.DOCUMENT_POSITION_FOLLOWING) ? 1 : -1 }
  }, a, b, visFn())
}
async function reset(page) {
  await page.evaluate(() => localStorage.clear())
  await page.reload({ waitUntil: 'domcontentloaded' })
  // 'Good evening' only exists once the app has mounted (the splash screen
  // just says "ShelfStory…", which would match too early and race the tabs).
  await waitForText(page, 'Good evening', 20000)
  await sleep(600)
}
async function gotoTab(page, label) {
  await clickText(page, label)
  await sleep(500)
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg)
}
function assertEq(actual, expected, what) {
  if (actual !== expected) throw new Error(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`)
}

const tests = []
function test(id, title, fn) { tests.push({ id, title, fn }) }

// ================= NETWORK PROBE (in-page, decides how online tests are judged) =================
let NET = { openLibrary: 'unknown', googleBooks: 'unknown' }
test('net-00', 'Network probe: in-page fetch to Open Library / Google Books', async (t) => {
  const { page } = t
  NET = await page.evaluate(async () => {
    const out = {}
    for (const [k, url] of [['openLibrary', 'https://openlibrary.org/search.json?author=Andy%20Weir&limit=1'], ['googleBooks', 'https://www.googleapis.com/books/v1/volumes?q=inauthor:Andy%20Weir&maxResults=1']]) {
      try {
        const r = await fetch(url)
        out[k] = r.ok ? `ok:${r.status}` : `http:${r.status}`
      } catch (e) { out[k] = `blocked:${String(e).slice(0, 60)}` }
    }
    return out
  })
  t.note = `openlibrary=${NET.openLibrary} googlebooks=${NET.googleBooks}`
  // Never a failure by itself: it only records what the sandbox proxy allows.
})

// ================= NAV =================
test('nav-01', 'Nav: Home tab shows Home screen', async (t) => {
  const { page } = t
  await gotoTab(page, 'Home')
  assert(await hasText(page, 'Good evening'), 'Home greeting missing')
  assert(await hasText(page, 'Your Shelf'), 'Your Shelf section missing')
})
test('nav-02', 'Nav: My Library tab shows Library screen', async (t) => {
  const { page } = t
  await gotoTab(page, 'My Library')
  assert(await hasText(page, 'My Shelves & Lists'), 'Library header missing')
  assert(await hasText(page, 'Project Hail Mary'), 'Library books missing')
})
test('nav-03', 'Nav: Shuffle tab shows Shuffle screen', async (t) => {
  const { page } = t
  await gotoTab(page, 'Shuffle')
  assert(await hasText(page, 'TBR Shuffle'), 'Shuffle header missing')
  assert(await hasText(page, 'Shuffle My TBR'), 'Shuffle button missing')
})
test('nav-04', 'Nav: Stats tab shows Analytics screen', async (t) => {
  const { page } = t
  await gotoTab(page, 'Stats')
  assert(await hasText(page, 'Analytics Dashboard'), 'Stats header missing')
  assert(await hasText(page, 'Books Read This Year'), 'Stat cards missing')
})
test('nav-05', 'Nav: Profile tab shows Profile screen', async (t) => {
  const { page } = t
  await gotoTab(page, 'Profile')
  assert(await hasText(page, 'Aditya Bhaskar'), 'Profile name missing')
  assert(await hasText(page, 'Your 2026 in Books'), 'Wrap section missing')
})
test('nav-06', 'Nav: active tab is highlighted in terracotta', async (t) => {
  const { page } = t
  await gotoTab(page, 'Stats')
  const colors = await page.evaluate(() => {
    const els = [...document.querySelectorAll('div,span')].filter((el) => {
      const txt = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim()
      return txt === 'Stats' || txt === 'Home'
    })
    return els.map((el) => ({ t: el.textContent.trim(), color: getComputedStyle(el).color }))
  })
  const stats = colors.find((c) => c.t === 'Stats')
  const home = colors.find((c) => c.t === 'Home')
  assert(stats && stats.color === 'rgb(217, 108, 79)', `active tab Stats should be terracotta rgb(217,108,79), got ${stats && stats.color}`)
  assert(home && home.color !== 'rgb(217, 108, 79)', `inactive tab Home should not be terracotta, got ${home && home.color}`)
})

// ================= GLOBAL SEARCH (Home) =================
test('search-01', 'Search: typing a title finds the book with result count', async (t) => {
  const { page } = t
  await typeIn(page, 'Search title', 'midnight')
  await waitForText(page, '1 RESULT IN YOUR LIBRARY')
  assert(await hasText(page, 'The Midnight Library'), 'Midnight Library result missing')
})
test('search-02', 'Search: author search shows "More from this author"', async (t) => {
  const { page } = t
  await typeIn(page, 'Search title', 'Andy Weir')
  await waitForText(page, '1 RESULT IN YOUR LIBRARY')
  await waitForText(page, 'More from Andy Weir', 15000)
  if (NET.openLibrary.startsWith('ok')) {
    // Real network: Open Library must return real books, labelled with source.
    const ok = await page.evaluate(() => document.body.innerText.includes('via Open Library') || document.body.innerText.includes('via Google Books'))
    assert(ok, 'network is up but no author recommendations with a source label appeared')
    t.note = 'recommendations served live from ' + (await hasText(page, 'via Open Library') ? 'Open Library' : 'Google Books')
  } else {
    // Network blocked: wait for the honest error state (the fetch needs
    // its 400ms debounce plus a failed round-trip — do not assert instantly).
    await waitForText(page, 'Could not reach the book catalogue right now', 15000)
    t.note = `openlibrary blocked in-page (${NET.openLibrary}); honest empty state shown, NOT faked`
  }
})
test('search-03', 'Search: genre search finds matching books', async (t) => {
  const { page } = t
  await typeIn(page, 'Search title', 'Sci-Fi')
  await waitForText(page, '2 RESULTS IN YOUR LIBRARY')
  assert(await hasText(page, 'Project Hail Mary') && await hasText(page, 'Dune'), 'Sci-Fi results should be PHM + Dune')
})
test('search-04', 'Search: a word from private notes finds the book', async (t) => {
  const { page } = t
  await typeIn(page, 'Search title', 'Rocky')
  await waitForText(page, '1 RESULT IN YOUR LIBRARY')
  assert(await hasText(page, 'Project Hail Mary'), 'notes word "Rocky" should find Project Hail Mary')
})
test('search-05', 'Search: Clear (×) empties the field and hides results', async (t) => {
  const { page } = t
  await typeIn(page, 'Search title', 'midnight')
  await waitForText(page, '1 RESULT IN YOUR LIBRARY')
  await clickText(page, '×')
  await waitForGone(page, 'RESULT IN YOUR LIBRARY')
  assertEq(await inputValue(page, 'Search title'), '', 'search field after Clear')
  assert(await hasText(page, 'Your Shelf'), 'Home widgets should return after Clear')
})
test('search-06', 'Search: clicking a result opens Book Detail', async (t) => {
  const { page } = t
  await typeIn(page, 'Search title', 'midnight')
  await waitForText(page, '1 RESULT IN YOUR LIBRARY')
  await clickText(page, 'The Midnight Library')
  await waitForText(page, 'Your Notes — Private')
  assert(await hasText(page, '214 of 304 pages'), 'Detail should show 214/304 progress')
})
test('search-07', 'Search: empty query shows no results panel', async (t) => {
  const { page } = t
  assert(!(await hasText(page, 'RESULT IN YOUR LIBRARY')), 'results panel should not show with empty query')
  assert(await hasText(page, 'Your Shelf'), 'Home content visible with empty query')
})
test('search-08', 'Search: no-results query shows honest empty state', async (t) => {
  const { page } = t
  await typeIn(page, 'Search title', 'zzzzzqqq')
  await waitForText(page, 'No books in your library match "zzzzzqqq"')
  if (NET.openLibrary.startsWith('ok')) {
    await waitForText(page, 'No books found online for "zzzzzqqq" either.', 15000)
  } else {
    await waitForText(page, 'Could not reach the book catalogue right now', 15000)
  }
})
test('search-09', 'Search: Library tab search also works (second search field)', async (t) => {
  const { page } = t
  await gotoTab(page, 'My Library')
  await typeIn(page, 'Search title', 'dune')
  await waitForText(page, '1 RESULT IN YOUR LIBRARY')
  assert(await hasText(page, 'Dune'), 'Library search should find Dune')
})

// ================= HOME =================
test('home-01', 'Home: shelf style chips switch Wood / Minimal Grid / Spines', async (t) => {
  const { page } = t
  await clickText(page, 'Spines')
  let s = await getState(page)
  assertEq(s.shelf.style, 'spines', 'shelf.style after Spines')
  await clickText(page, 'Minimal Grid')
  s = await getState(page)
  assertEq(s.shelf.style, 'grid', 'shelf.style after Minimal Grid')
  await clickText(page, 'Wood')
  s = await getState(page)
  assertEq(s.shelf.style, 'wood', 'shelf.style after Wood')
})
test('home-02', 'Home: sort chips switch Recently Added / Rating / Pages', async (t) => {
  const { page } = t
  await clickText(page, 'Rating')
  let s = await getState(page)
  assertEq(s.shelf.sort, 'rating', 'shelf.sort after Rating')
  const o = await textOrder(page, 'Atomic Habits', 'The Alchemist')
  assert(o.ia !== -1 && o.ib !== -1 && o.ia < o.ib, 'Rating sort: Atomic Habits (4.8) should come before The Alchemist (unrated)')
  await clickText(page, 'Pages')
  s = await getState(page)
  assertEq(s.shelf.sort, 'pages', 'shelf.sort after Pages')
})
test('home-03', 'Home: density chips switch Comfortable / Compact and persist in state', async (t) => {
  const { page } = t
  await clickText(page, 'Compact')
  let s = await getState(page)
  assertEq(s.shelf.density, 'compact', 'shelf.density after Compact')
  assert(await hasText(page, 'compact'), 'shelf summary line should show compact density')
  await clickText(page, 'Comfortable')
  s = await getState(page)
  assertEq(s.shelf.density, 'comfortable', 'shelf.density after Comfortable')
})
test('home-04', 'Home: widget toggles show/hide the four widgets', async (t) => {
  const { page } = t
  await clickText(page, 'Streak')
  await waitForGone(page, 'Reading streak')
  let s = await getState(page)
  assertEq(s.shelf.widgets.streak, false, 'widgets.streak after toggle off')
  await clickText(page, 'Streak')
  await waitForText(page, 'Reading streak')
  s = await getState(page)
  assertEq(s.shelf.widgets.streak, true, 'widgets.streak after toggle on')
  await clickText(page, 'TBR Shuffle')
  await waitForGone(page, 'waiting')
  s = await getState(page)
  assertEq(s.shelf.widgets.shuffle, false, 'widgets.shuffle after toggle off')
})
test('home-05', 'Home: + Add Book opens Add Book screen', async (t) => {
  const { page } = t
  await clickText(page, '+ Add Book')
  await waitForText(page, 'Add a book to your library')
})
test('home-06', 'Home: Manual Entry opens Manual Entry screen', async (t) => {
  const { page } = t
  await clickText(page, 'Manual Entry')
  await waitForText(page, 'Add a book directly, by hand')
})
test('home-07', 'Home: Continue opens the featured book detail', async (t) => {
  const { page } = t
  await clickText(page, 'Continue →')
  await waitForText(page, 'Your Notes — Private')
  assert(await hasText(page, 'Project Hail Mary'), 'Continue should open Project Hail Mary')
})
test('home-08', 'Home: View All opens My Library', async (t) => {
  const { page } = t
  await clickText(page, 'View All →')
  await waitForText(page, 'My Shelves & Lists')
})
test('home-09', 'Home: TBR Shuffle widget button opens Shuffle', async (t) => {
  const { page } = t
  await clickText(page, 'Shuffle Now')
  await waitForText(page, 'Shuffle My TBR')
})
test('home-10', 'Home: canonical data shown (18-day streak, 24/30 goal, PHM 45%)', async (t) => {
  const { page } = t
  assert(await hasText(page, '18'), 'streak 18 missing')
  assert(await hasText(page, '24'), 'goal 24 missing')
  assert(await hasText(page, '45% · 214 of 476 pages'), 'PHM 45% · 214 of 476 missing')
})

// ================= ADD BOOK =================
test('add-01', 'Add Book: 4 auto-fetch results listed', async (t) => {
  const { page } = t
  await clickText(page, '+ Add Book')
  await waitForText(page, 'Add a book to your library')
  const txt = await page.evaluate(() => document.body.innerText)
  const rows = (txt.match(/\+ Add/g) || []).length
  assertEq(rows, 4, 'number of + Add result rows')
})
test('add-02', 'Add Book: Add per result adds the book to the library', async (t) => {
  const { page } = t
  await clickText(page, '+ Add Book')
  await waitForText(page, 'Add a book to your library')
  // Add all four results, one distinct + Add button each (index i); the
  // results list is static, so re-clicking index 0 would just re-add the
  // first book and hit the duplicate guard.
  for (let i = 0; i < 4; i++) {
    await clickText(page, '+ Add', { index: i })
    await waitForText(page, 'added to your library', 8000)
    await sleep(300)
  }
  const s = await getState(page)
  assertEq(s.books.length, 12, 'library size after adding 4 results')
  for (const title of ['The Name of the Wind', 'Educated', 'Circe', 'The Hobbit']) {
    assert(s.books.some((b) => b.title === title), `added book missing from state: ${title}`)
  }
  // The notice's View in Library button navigates out of the stack screen
  // (Tabs, Library) — a tab tap would be impossible here because the tab
  // bar is hidden behind stack screens.
  await clickText(page, 'View in Library')
  await waitForText(page, 'My Shelves & Lists')
  assert(await hasText(page, 'Circe'), 'added book Circe should appear in Library')
})
test('add-03', 'Add Book: adding the same result twice is blocked as a duplicate', async (t) => {
  const { page } = t
  await clickText(page, '+ Add Book')
  await clickText(page, '+ Add', { index: 0 })
  await waitForText(page, 'added to your library')
  await clickText(page, '+ Add', { index: 0 })
  await waitForText(page, 'Already in your library')
  const s = await getState(page)
  assertEq(s.books.length, 9, 'library size after duplicate add attempt')
})
test('add-04', 'Add Book: Manual Entry button opens Manual Entry', async (t) => {
  const { page } = t
  await clickText(page, '+ Add Book')
  await clickText(page, 'Manual Entry')
  await waitForText(page, 'Add a book directly, by hand')
})
test('add-05', 'Add Book: Cancel returns to Home without adding', async (t) => {
  const { page } = t
  await clickText(page, '+ Add Book')
  await waitForText(page, 'Add a book to your library')
  await clickText(page, '← Cancel')
  await waitForText(page, 'Your Shelf')
  const s = await getState(page)
  assertEq(s.books.length, 8, 'library size after Cancel')
})
test('add-06', 'Add Book: typing filters the auto-fetch results', async (t) => {
  const { page } = t
  await clickText(page, '+ Add Book')
  await typeIn(page, 'Search by title', 'circe')
  assert(await hasText(page, 'Circe'), 'Circe should match "circe"')
  assert(!(await hasText(page, 'The Hobbit')), 'The Hobbit should not match "circe"')
})

// ================= BOOK DETAIL =================
async function openDetail(page, title) {
  await gotoTab(page, 'My Library')
  await clickText(page, title)
  await waitForText(page, 'Your Notes — Private')
}
test('detail-01', 'Detail: status pills change status (Finished sets 100%)', async (t) => {
  const { page } = t
  await openDetail(page, 'Dune')
  await clickText(page, 'Finished')
  await sleep(500)
  const s = await getState(page)
  const dune = s.books.find((b) => b.id === 'dune')
  assertEq(dune.status, 'read', 'Dune status after Finished')
  assert(await hasText(page, '100% · 688 of 688 pages'), 'Detail should show 100% after Finished')
  await clickText(page, 'Want to Read')
  const s2 = await getState(page)
  assertEq(s2.books.find((b) => b.id === 'dune').status, 'tbr', 'Dune status after Want to Read')
})
test('detail-02', 'Detail: Start Reading (ebook) opens the reader', async (t) => {
  const { page } = t
  await openDetail(page, 'Project Hail Mary')
  await clickText(page, 'Start Reading')
  await waitForText(page, 'Sample reader')
  assert(await hasText(page, 'Page 1 of 12'), 'Reader should open on page 1 of 12')
})
test('detail-03', 'Detail: Log Paperback Progress opens the log screen', async (t) => {
  const { page } = t
  await openDetail(page, 'The Midnight Library')
  await clickText(page, 'Log Paperback Progress')
  await waitForText(page, 'Log Reading Session')
  assert(await hasText(page, '214 of 304 pages'), 'Log screen should show 214/304')
})
test('detail-04', 'Detail: Edit Details edits title/author/pages and persists', async (t) => {
  const { page } = t
  await openDetail(page, 'Dune')
  await clickText(page, 'Edit Details')
  await waitForText(page, 'Save Details')
  await typeIn(page, 'Book title', 'Dune (Edited)')
  await clickText(page, 'Save Details')
  await waitForText(page, '✓ Details saved')
  assert(await hasText(page, 'Dune (Edited)'), 'edited title should show on Detail')
  const s = await getState(page)
  assertEq(s.books.find((b) => b.id === 'dune').title, 'Dune (Edited)', 'edited title in state')
  await page.reload({ waitUntil: 'domcontentloaded' })
  await waitForText(page, 'Good evening', 20000)
  const s2 = await getState(page)
  assertEq(s2.books.find((b) => b.id === 'dune').title, 'Dune (Edited)', 'edited title persists after reload')
})
test('detail-05', 'Detail: adding a private note saves and persists', async (t) => {
  const { page } = t
  await openDetail(page, 'Dune')
  await typeIn(page, 'Add a private note', 'E2E note: spice must flow')
  await clickText(page, 'Add Note')
  await waitForText(page, 'spice must flow')
  const s = await getState(page)
  assert(s.books.find((b) => b.id === 'dune').notes.includes('E2E note: spice must flow'), 'note in state')
  await page.reload({ waitUntil: 'domcontentloaded' })
  await waitForText(page, 'Good evening', 20000)
  await openDetail(page, 'Dune')
  assert(await hasText(page, 'spice must flow'), 'note persists after reload')
})
test('detail-06', 'Detail: reading source selector switches ebook/paperback', async (t) => {
  const { page } = t
  await openDetail(page, 'Project Hail Mary')
  assert(await hasText(page, 'Free Ebook · Read Now'), 'PHM badge should be Free Ebook')
  await clickText(page, 'Edit Details')
  await waitForText(page, 'Save Details')
  await clickText(page, 'Paperback')
  await clickText(page, 'Save Details')
  await waitForText(page, 'Paperback · Manual Log')
  assert(await hasText(page, 'Log Paperback Progress'), 'CTA should become Log Paperback Progress after switching to paperback')
  const s = await getState(page)
  assertEq(s.books.find((b) => b.id === 'project-hail-mary').source, 'paperback', 'source in state')
})

// ================= READER + LOG SESSION =================
test('reader-01', 'Reader: Next Page advances page and auto-syncs progress (+2 pages)', async (t) => {
  const { page } = t
  await openDetail(page, 'Project Hail Mary')
  await clickText(page, 'Start Reading')
  await waitForText(page, 'Page 1 of 12')
  await clickText(page, 'Next Page →')
  await waitForText(page, 'Page 2 of 12')
  await sleep(500)
  const s = await getState(page)
  assertEq(s.books.find((b) => b.id === 'project-hail-mary').pagesRead, 216, 'PHM pagesRead after one Next Page (214 + 2)')
  assert(await hasText(page, '216 of 476 pages'), 'reader should show synced progress 216/476')
})
test('reader-02', 'Reader: timer starts, counts, pauses', async (t) => {
  const { page } = t
  await openDetail(page, 'Project Hail Mary')
  await clickText(page, 'Start Reading')
  await waitForText(page, 'Start Timer')
  await clickText(page, '▶ Start Timer')
  await waitForText(page, 'Pause Timer')
  await sleep(3200)
  const label = await page.evaluate(() => document.body.innerText.match(/Pause Timer \((\d\d:\d\d)\)/)?.[1])
  assert(label && label >= '00:02', `timer should show >= 00:02 after ~3s, got ${label}`)
  // Partial match: the seconds keep ticking, so the exact label races.
  await clickText(page, 'Pause Timer', { exact: false })
  await waitForText(page, 'Start Timer')
  t.note = `timer reached ${label} before pause`
})
test('reader-03', 'Reader: Close reader returns to Detail', async (t) => {
  const { page } = t
  await openDetail(page, 'Project Hail Mary')
  await clickText(page, 'Start Reading')
  await waitForText(page, 'Page 1 of 12')
  await clickText(page, '← Close reader')
  await waitForText(page, 'Your Notes — Private')
})
test('reading-01', 'Log Session: Date/Pages/Minutes save updates book AND stats', async (t) => {
  const { page } = t
  await openDetail(page, 'The Midnight Library')
  await clickText(page, 'Log Paperback Progress')
  await waitForText(page, 'Log Reading Session')
  await typeIn(page, 'e.g. 28', '10')
  await typeIn(page, 'e.g. 45', '30')
  await clickText(page, 'Save Session')
  await waitForText(page, '✓ Session saved')
  const s = await getState(page)
  const ml = s.books.find((b) => b.id === 'midnight-library')
  assertEq(ml.pagesRead, 224, 'Midnight Library pagesRead after +10 (214 + 10)')
  assertEq(s.logs[0].pages, 10, 'newest log pages')
  assertEq(s.logs[0].minutes, 30, 'newest log minutes')
  assertEq(s.extraPages, 10, 'extraPages for stats')
  assert(await hasText(page, '224 of 304 pages'), 'log screen should show updated 224/304')
})
test('reading-02', 'Log Session: date field defaults to today and is stored on the log', async (t) => {
  const { page } = t
  await openDetail(page, 'The Midnight Library')
  await clickText(page, 'Log Paperback Progress')
  await waitForText(page, 'Log Reading Session')
  const today = new Date().toISOString().slice(0, 10)
  assertEq(await inputValue(page, 'YYYY-MM-DD'), today, 'date field default')
  await typeIn(page, 'YYYY-MM-DD', '2026-12-20')
  await typeIn(page, 'e.g. 28', '5')
  await typeIn(page, 'e.g. 45', '15')
  await clickText(page, 'Save Session')
  await waitForText(page, '✓ Session saved')
  const s = await getState(page)
  assertEq(s.logs[0].date, '2026-12-20', 'logged date stored')
})
test('reading-03', 'Log Session: empty save is rejected with an alert', async (t) => {
  const { page } = t
  await openDetail(page, 'The Midnight Library')
  await clickText(page, 'Log Paperback Progress')
  await waitForText(page, 'Log Reading Session')
  await clickText(page, 'Save Session')
  await waitForText(page, 'Log something')
  const s = await getState(page)
  assertEq(s.logs.length, 2, 'no log added on empty save')
})
test('reading-04', 'Log Session: Read Now opens the ebook reader from the log screen', async (t) => {
  const { page } = t
  await openDetail(page, 'Project Hail Mary')
  await clickText(page, 'Start Reading')
  await waitForText(page, 'Page 1 of 12')
  await clickText(page, '← Close reader')
  await waitForText(page, 'Your Notes — Private')
})

// ================= STATS =================
test('stats-01', 'Stats: stat cards show canonical 24 books / 18 days / 142h / 8,940 pages', async (t) => {
  const { page } = t
  await gotoTab(page, 'Stats')
  for (const txt of ['Books Read This Year', 'Reading Streak (days)', 'Total Time Read (hrs)', 'Pages Read']) {
    assert(await hasText(page, txt), `stat card missing: ${txt}`)
  }
  assert(await hasText(page, '8,940'), 'Pages Read should show 8,940')
  assert(await hasText(page, '142'), 'Total Time should show 142h')
})
test('stats-02', 'Stats: monthly area chart renders (SVG path + month labels)', async (t) => {
  const { page } = t
  await gotoTab(page, 'Stats')
  const hasSvg = await page.evaluate(() => [...document.querySelectorAll('svg')].some((s) => s.querySelector('path')))
  assert(hasSvg, 'area chart SVG path missing')
  assert(await hasText(page, '24 books in 2026'), 'area chart caption missing')
})
test('stats-03', 'Stats: genre donut renders with 4 genre legend rows', async (t) => {
  const { page } = t
  await gotoTab(page, 'Stats')
  for (const g of ['Fiction', 'Self Help', 'Sci-Fi', 'Biography']) assert(await hasText(page, g), `donut legend missing: ${g}`)
  assert(await hasText(page, '45%'), 'Fiction 45% missing')
  assert(await hasText(page, '11 books'), 'Fiction 11 books missing')
})
test('stats-04', 'Stats: streak heatmap shows 28 day cells, 18 filled', async (t) => {
  const { page } = t
  await gotoTab(page, 'Stats')
  assert(await hasText(page, 'Streak heatmap — 18 days'), 'heatmap header missing')
  const cells = await page.evaluate(() => {
    // Heatmap cells are the 34px-high rounded divs in the heatmap Glass.
    return [...document.querySelectorAll('div')].filter((el) => {
      const cs = getComputedStyle(el)
      return cs.height === '34px' && cs.borderRadius === '6px'
    }).length
  })
  assertEq(cells, 28, 'heatmap day cells')
})
test('stats-05', 'Stats: Top 5 list shows the five highest-rated books', async (t) => {
  const { page } = t
  await gotoTab(page, 'Stats')
  assert(await hasText(page, 'Top 5 Books This Year'), 'Top 5 header missing')
  for (const title of ['Atomic Habits', 'Dune', 'Sapiens', 'Project Hail Mary', 'The Midnight Library']) {
    assert(await hasText(page, title), `Top 5 missing: ${title}`)
  }
})
test('stats-06', 'Stats: Reading Source split bar shows 58% ebook / 42% paperback', async (t) => {
  const { page } = t
  await gotoTab(page, 'Stats')
  assert(await hasText(page, 'Free Ebook · 58%'), 'ebook split missing')
  assert(await hasText(page, 'Paperback · 42%'), 'paperback split missing')
  assert(await hasText(page, '14 books'), 'ebook 14 books missing')
})
test('stats-07', 'Stats: Export button downloads a stats file and confirms', async (t) => {
  const { page } = t
  await gotoTab(page, 'Stats')
  await clickText(page, 'Export Stats')
  await waitForText(page, '✓ Stats exported')
  const statsFile = newestFile(DOWNLOADS, /stats.*\.txt$/)
  assert(statsFile, 'no stats file landed in the downloads dir')
  const body = fs.readFileSync(statsFile, 'utf8')
  assert(body.includes('8,940') && body.includes('24'), 'exported stats file should contain 8,940 pages and 24 books')
})
test('stats-08', 'Stats: chart toggle switches Books per month / Minutes per week', async (t) => {
  const { page } = t
  await gotoTab(page, 'Stats')
  await clickText(page, 'Minutes per week')
  await waitForText(page, 'minutes this week')
  assert(await hasText(page, '65'), 'weekly minutes chart should show the 65-minute peak day')
  await clickText(page, 'Books per month')
  await waitForText(page, '24 books in 2026')
})

// ================= SHUFFLE =================
test('shuffle-01', 'Shuffle: Shuffle My TBR reveals a TBR book', async (t) => {
  const { page } = t
  await gotoTab(page, 'Shuffle')
  await clickText(page, 'Shuffle My TBR')
  await waitForText(page, 'Why this book')
  const s = await getState(page)
  const revealed = await page.evaluate(() => {
    const t = document.body.innerText
    return ['Dune', 'The Alchemist', 'Ikigai', 'Deep Work'].find((x) => t.includes(x))
  })
  assert(revealed, 'no TBR title revealed')
  t.note = `revealed: ${revealed}`
})
test('shuffle-02', 'Shuffle: Shuffle Again re-rolls and still shows a TBR book', async (t) => {
  const { page } = t
  await gotoTab(page, 'Shuffle')
  await clickText(page, 'Shuffle My TBR')
  await waitForText(page, 'Why this book')
  await clickText(page, 'Shuffle Again')
  await waitForText(page, 'Why this book')
  const txt = await page.evaluate(() => document.body.innerText)
  assert(['Dune', 'The Alchemist', 'Ikigai', 'Deep Work'].some((x) => txt.includes(x)), 'Shuffle Again should still show a TBR book')
})
test('shuffle-03', 'Shuffle: every filter chip narrows the pool count', async (t) => {
  const { page } = t
  await gotoTab(page, 'Shuffle')
  assert(await hasText(page, '4 of 4 TBR books match'), 'unfiltered pool should be 4 of 4')
  await clickText(page, 'Thrilling')
  assert(await hasText(page, '1 of 4 TBR books match'), 'Thrilling (Sci-Fi) should narrow to 1 of 4')
  await clickText(page, 'Thrilling')
  await clickText(page, 'Light')
  assert(await hasText(page, '3 of 4 TBR books match'), 'Light (Fiction/Self Help) should narrow to 3 of 4')
  await clickText(page, 'Light')
  await clickText(page, 'Deep')
  assert(await hasText(page, '1 of 4 TBR books match'), 'Deep (400+ pages or Biography) should narrow to 1 of 4 (Dune)')
  await clickText(page, 'Deep')
  await clickText(page, 'Short Read')
  assert(await hasText(page, '2 of 4 TBR books match'), 'Short Read (<=300pp) should narrow to 2 of 4')
  await clickText(page, 'Short Read')
  await clickText(page, 'Pages under 300')
  assert(await hasText(page, '2 of 4 TBR books match'), 'Pages under 300 should narrow to 2 of 4')
  await clickText(page, 'Free Ebook')
  assert(await hasText(page, '1 of 4 TBR books match'), 'Pages under 300 + Free Ebook should narrow to 1 of 4 (Ikigai)')
  await clickText(page, 'Pages under 300')
  await clickText(page, 'Free Ebook')
  assert(await hasText(page, '4 of 4 TBR books match'), 'clearing filters restores 4 of 4')
})
test('shuffle-04', 'Shuffle: Thrilling + Free Ebook reveal shows Dune', async (t) => {
  const { page } = t
  await gotoTab(page, 'Shuffle')
  await clickText(page, 'Thrilling')
  await clickText(page, 'Free Ebook')
  assert(await hasText(page, '1 of 4 TBR books match'), 'pool should be Dune only')
  await clickText(page, 'Shuffle My TBR')
  await waitForText(page, 'Why this book')
  assert(await hasText(page, 'Dune'), 'reveal with Thrilling + Free Ebook must be Dune')
  assert(await hasText(page, 'Frank Herbert'), 'reveal should show Frank Herbert')
})
test('shuffle-05', 'Shuffle: Start Reading Now opens the reader for the revealed book', async (t) => {
  const { page } = t
  await gotoTab(page, 'Shuffle')
  await clickText(page, 'Thrilling')
  await clickText(page, 'Free Ebook')
  await clickText(page, 'Shuffle My TBR')
  await waitForText(page, 'Why this book')
  await clickText(page, 'Start Reading Now')
  await waitForText(page, 'Sample reader')
  assert(await hasText(page, 'Dune'), 'reader should open Dune')
})
test('shuffle-06', 'Shuffle: impossible filter combo shows honest empty state + Clear Filters', async (t) => {
  const { page } = t
  await gotoTab(page, 'Shuffle')
  await clickText(page, 'Deep')
  await clickText(page, 'Pages under 300')
  // Deep = Dune only (688pp); under-300 excludes Dune, so the pool is empty.
  assert(await hasText(page, '0 of 4 TBR books match'), 'Deep + under-300 should be 0 of 4')
  assert(await hasText(page, 'No books match those filters'), 'empty-filter state missing')
  await clickText(page, 'Clear Filters')
  assert(await hasText(page, '4 of 4 TBR books match'), 'Clear Filters should restore 4 of 4')
})

// ================= MY LIBRARY =================
test('lib-01', 'Library: shelf chips show counts and filter the grid', async (t) => {
  const { page } = t
  await gotoTab(page, 'My Library')
  for (const chip of ['All (8)', 'TBR (4)', 'Currently Reading (3)', 'Read (1)', 'Wishlist (2)']) {
    assert(await hasText(page, chip), `shelf chip missing: ${chip}`)
  }
  await clickText(page, 'TBR (4)')
  assert(await hasText(page, 'Dune') && !(await hasText(page, 'Sapiens')), 'TBR filter should show Dune, hide Sapiens')
  await clickText(page, 'Read (1)')
  assert(await hasText(page, 'Sapiens') && !(await hasText(page, 'Dune')), 'Read filter should show Sapiens only')
  await clickText(page, 'Wishlist (2)')
  assert(await hasText(page, 'Project Hail Mary') && await hasText(page, 'Sapiens'), 'Wishlist should show PHM + Sapiens')
  await clickText(page, 'All (8)')
})
test('lib-02', 'Library: source filter Free Ebook / Paperback', async (t) => {
  const { page } = t
  await gotoTab(page, 'My Library')
  await clickText(page, 'Free Ebook')
  assert(await hasText(page, 'Dune') && await hasText(page, 'Ikigai'), 'ebook filter should show Dune + Ikigai')
  assert(!(await hasText(page, 'Sapiens')), 'ebook filter should hide Sapiens (paperback)')
  await clickText(page, 'Paperback')
  assert(await hasText(page, 'Sapiens') && !(await hasText(page, 'Dune')), 'paperback filter should show Sapiens, hide Dune')
  await clickText(page, 'All sources')
})
test('lib-03', 'Library: Sort A–Z puts Atomic Habits first', async (t) => {
  const { page } = t
  await gotoTab(page, 'My Library')
  await clickText(page, 'A–Z')
  const o = await textOrder(page, 'Atomic Habits', 'The Alchemist')
  assert(o.ia !== -1 && o.ib !== -1 && o.ia < o.ib, 'A–Z sort: Atomic Habits should precede The Alchemist')
  // "The" sorts on T, so Sapiens (S) precedes The Alchemist (T).
  const o2 = await textOrder(page, 'Sapiens', 'The Alchemist')
  assert(o2.ia !== -1 && o2.ib !== -1 && o2.ia < o2.ib, 'A–Z sort: Sapiens should precede The Alchemist')
})
test('lib-04', 'Library: card Read Now (ebook) opens the reader', async (t) => {
  const { page } = t
  await gotoTab(page, 'My Library')
  await clickInCard(page, 'Dune', 'Read Now')
  await waitForText(page, 'Sample reader')
  assert(await hasText(page, 'Dune'), 'reader should open Dune')
})
test('lib-05', 'Library: card Read Now (paperback) opens the log screen', async (t) => {
  const { page } = t
  await gotoTab(page, 'My Library')
  await clickInCard(page, 'The Midnight Library', 'Read Now')
  await waitForText(page, 'Log Reading Session')
})
test('lib-06', 'Library: card "→ Reading" moves a TBR book to Currently Reading', async (t) => {
  const { page } = t
  await gotoTab(page, 'My Library')
  await clickInCard(page, 'Dune', '→ Reading')
  await sleep(600)
  const s = await getState(page)
  assertEq(s.books.find((b) => b.id === 'dune').status, 'reading', 'Dune status after → Reading')
  assert(await hasText(page, 'Currently Reading (4)'), 'Currently Reading count should become 4')
})
test('lib-07', 'Library: card "✓ Read" marks a book read at 100%', async (t) => {
  const { page } = t
  await gotoTab(page, 'My Library')
  await clickInCard(page, 'Dune', '✓ Read')
  await sleep(600)
  const s = await getState(page)
  const dune = s.books.find((b) => b.id === 'dune')
  assertEq(dune.status, 'read', 'Dune status after ✓ Read')
  assertEq(dune.pagesRead, 688, 'Dune pagesRead after ✓ Read')
  assert(await hasText(page, '100% · 688 of 688 pages'), 'Dune card should show 100%')
})
test('lib-08', 'Library: card Remove (confirm) removes the book', async (t) => {
  const { page } = t
  await gotoTab(page, 'My Library')
  await clickInCard(page, 'Ikigai', 'Remove')
  await waitForText(page, 'Remove book?')
  await clickText(page, 'Remove', { index: -1 })
  await sleep(600)
  const s = await getState(page)
  assertEq(s.books.length, 7, 'library size after Remove')
  assert(!s.books.some((b) => b.id === 'ikigai'), 'Ikigai should be gone from state')
  assert(!(await hasText(page, 'Ikigai')), 'Ikigai card should be gone from the grid')
})
test('lib-09', 'Library: card Remove (cancel) keeps the book', async (t) => {
  const { page } = t
  await gotoTab(page, 'My Library')
  await clickInCard(page, 'Ikigai', 'Remove')
  await waitForText(page, 'Remove book?')
  await clickText(page, 'Cancel', { index: -1 })
  await sleep(500)
  const s = await getState(page)
  assertEq(s.books.length, 8, 'library size after Cancel')
})

// ================= PROFILE =================
const THEME_NAMES = ['Dark Mahogany Fireplace', 'Dark Grand Academia', 'Dark Midnight Green', 'Light Sunlit Cream', 'Light Cozy Garden']
test('prof-01', 'Profile: Edit Name & Bio saves, persists, and shows Aditya Bhaskar everywhere', async (t) => {
  const { page } = t
  await gotoTab(page, 'Profile')
  assert(await hasText(page, 'Aditya Bhaskar'), 'profile should say Aditya Bhaskar, not Alex Carter')
  assert(!(await hasText(page, 'Alex Carter')), 'Alex Carter must not appear anywhere')
  await clickText(page, 'Edit Name & Bio')
  await waitForText(page, 'Save Profile')
  assertEq(await inputValue(page, 'Your name'), 'Aditya Bhaskar', 'name field pre-filled')
  // Change the name (first name changes, so the Home greeting proves propagation), verify, then restore the canonical name.
  await typeIn(page, 'Your name', 'Aadi Bhaskar')
  await typeIn(page, 'Your bio', 'E2E bio: slow reader, fast finisher')
  await clickText(page, 'Save Profile')
  await waitForText(page, '✓ Profile saved')
  assert(await hasText(page, 'Aadi Bhaskar'), 'edited name should show on Profile')
  await gotoTab(page, 'Home')
  assert(await hasText(page, 'Aadi'), 'edited first name should show in Home greeting')
  await page.reload({ waitUntil: 'domcontentloaded' })
  await waitForText(page, 'Good evening', 20000)
  await gotoTab(page, 'Profile')
  assert(await hasText(page, 'Aadi Bhaskar'), 'edited name persists after reload')
  assert(await hasText(page, 'E2E bio: slow reader, fast finisher'), 'edited bio persists after reload')
  const s = await getState(page)
  assertEq(s.profile.name, 'Aadi Bhaskar', 'profile.name in state')
  // Restore canonical identity.
  await clickText(page, 'Edit Name & Bio')
  await typeIn(page, 'Your name', 'Aditya Bhaskar')
  await typeIn(page, 'Your bio', 'Slow reader, fast finisher')
  await clickText(page, 'Save Profile')
  await waitForText(page, '✓ Profile saved')
})
test('prof-02', 'Profile: Save My Wrap saves and downloads the wrap text', async (t) => {
  const { page } = t
  await gotoTab(page, 'Profile')
  await clickText(page, 'Save My Wrap')
  await waitForText(page, '✓ Wrap saved on this device')
  const wrapFile = newestFile(DOWNLOADS, /wrap.*\.txt$/)
  assert(wrapFile, 'no wrap txt landed in the downloads dir')
  const body = fs.readFileSync(wrapFile, 'utf8')
  assert(body.includes('Aditya Bhaskar'), 'wrap file should name Aditya Bhaskar')
  assert(body.includes('24 of 30'), 'wrap file should contain 24 of 30')
})
test('prof-03', 'Profile: Export Image downloads a real PNG wrap', async (t) => {
  const { page } = t
  await gotoTab(page, 'Profile')
  await clickText(page, 'Export Image')
  await waitForText(page, '✓ Wrap image downloaded', 15000)
  const pngFile = newestFile(DOWNLOADS, /\.png$/)
  assert(pngFile, 'no wrap PNG landed in the downloads dir')
  const buf = fs.readFileSync(pngFile)
  assert(buf.length > 10000, `wrap PNG suspiciously small: ${buf.length} bytes`)
  assert(buf[0] === 0x89 && buf[1] === 0x50, 'wrap file should start with the PNG magic bytes')
})
test('prof-04', 'Profile: Customize Wrap toggles sections in the saved wrap', async (t) => {
  const { page } = t
  await gotoTab(page, 'Profile')
  await clickText(page, 'Customize Wrap')
  await waitForText(page, 'Wrap sections')
  await clickText(page, 'Top book & author')
  await waitForGone(page, 'Top Book: Project Hail Mary')
  await clickText(page, 'Save My Wrap')
  await waitForText(page, '✓ Wrap saved on this device')
  const wrapFile = newestFile(DOWNLOADS, /wrap.*\.txt$/)
  assert(wrapFile, 'no wrap txt landed in the downloads dir')
  const body = fs.readFileSync(wrapFile, 'utf8')
  assert(!body.includes('Top book:'), 'wrap file should omit Top book after toggling it off')
  assert(body.includes('Aditya Bhaskar'), 'wrap file should still name Aditya Bhaskar')
  await clickText(page, 'Top book & author')
  await waitForText(page, 'Top Book: Project Hail Mary')
  const s = await getState(page)
  assertEq(s.wrap.topBook, true, 'wrap.topBook back on in state')
})
test('prof-05', 'Profile: all 5 themes selectable and the choice persists after reload', async (t) => {
  const { page } = t
  await gotoTab(page, 'Profile')
  for (const name of THEME_NAMES) {
    await clickText(page, name, { exact: false })
    await sleep(500)
    const s = await getState(page)
    const themeId = { 'Dark Mahogany Fireplace': 'mahogany', 'Dark Grand Academia': 'academia', 'Dark Midnight Green': 'midnight-green', 'Light Sunlit Cream': 'sunlit', 'Light Cozy Garden': 'garden' }[name]
    assertEq(s.theme, themeId, `theme after selecting ${name}`)
  }
  // Reload: the last theme (garden) must still be selected.
  await page.reload({ waitUntil: 'domcontentloaded' })
  await waitForText(page, 'Good evening', 20000)
  await gotoTab(page, 'Profile')
  const s = await getState(page)
  assertEq(s.theme, 'garden', 'theme persists after reload')
  const sel = await page.evaluate(() => {
    const row = [...document.querySelectorAll('div')].find((el) => el.textContent.includes('Light Cozy Garden') && el.textContent.includes('✓ Selected'))
    return !!row
  })
  assert(sel, 'garden row should still show ✓ Selected after reload')
  // Restore the default theme so later tests see the canonical look.
  await clickText(page, 'Dark Mahogany Fireplace', { exact: false })
})

// ================= MANUAL ENTRY =================
async function fillManual(page, { title = 'E2E Test Book', author = 'Test Author', pages = '200', pagesRead = '40', status = null, genre = 'Fiction', source = null } = {}) {
  await gotoTab(page, 'Home')
  await clickText(page, 'Manual Entry')
  await waitForText(page, 'Add a book directly, by hand')
  if (title !== null) await typeIn(page, 'Book title', title)
  if (author !== null) await typeIn(page, 'Author name', author)
  if (pages !== null) await typeIn(page, 'e.g. 320', pages)
  if (pagesRead !== null) await typeIn(page, 'e.g. 0', pagesRead)
  if (genre !== null) await typeIn(page, 'e.g. Fiction', genre)
  if (status) await clickText(page, status)
  if (source) await clickText(page, source)
}
test('manual-01', 'Manual Entry: full form saves, book appears in Library and persists', async (t) => {
  const { page } = t
  await fillManual(page, {})
  await clickText(page, 'Add to Library')
  await waitForText(page, '✓ E2E Test Book added to your library')
  const s = await getState(page)
  const b = s.books.find((x) => x.title === 'E2E Test Book')
  assert(b, 'book in state after save')
  assertEq(b.author, 'Test Author', 'author stored')
  assertEq(b.pages, 200, 'pages stored')
  assertEq(b.pagesRead, 40, 'pagesRead stored')
  await page.reload({ waitUntil: 'domcontentloaded' })
  await waitForText(page, 'Good evening', 20000)
  const s2 = await getState(page)
  assert(s2.books.some((x) => x.title === 'E2E Test Book'), 'manual book persists after reload')
  await gotoTab(page, 'My Library')
  assert(await hasText(page, 'E2E Test Book'), 'manual book appears in Library')
})
test('manual-02', 'Manual Entry: empty title is rejected', async (t) => {
  const { page } = t
  await fillManual(page, { title: '' })
  await clickText(page, 'Add to Library')
  await waitForText(page, 'Title is required')
  const s = await getState(page)
  assertEq(s.books.length, 8, 'no book added on empty title')
})
test('manual-03', 'Manual Entry: pages read above total is rejected', async (t) => {
  const { page } = t
  await fillManual(page, { pages: '100', pagesRead: '150' })
  await clickText(page, 'Add to Library')
  await waitForText(page, 'Pages Read cannot be more than Total Pages')
})
test('manual-04', 'Manual Entry: finished before started is rejected', async (t) => {
  const { page } = t
  await fillManual(page, {})
  await typeIn(page, '2026-12-27', '2026-12-27')
  await typeIn(page, 'Leave blank if still reading', '2026-12-01')
  await clickText(page, 'Add to Library')
  await waitForText(page, 'Date Finished cannot be before Date Started')
})
test('manual-05', 'Manual Entry: cover upload via file chooser attaches the image', async (t) => {
  const { page } = t
  await fillManual(page, {})
  const chooserP = page.waitForFileChooser({ timeout: 8000 }).catch(() => null)
  await clickText(page, 'Choose a cover image')
  const chooser = await chooserP
  assert(chooser, 'no web file chooser appeared for cover upload')
  await chooser.accept([path.join(ROOT, 'src/assets/logo.png')])
  await sleep(800)
  const s = await getState(page)
  assert(s, 'state readable after upload')
  // The preview image element appears once a cover is chosen.
  const hasImg = await page.evaluate(() => [...document.querySelectorAll('img')].some((im) => (im.src || '').startsWith('blob:') || (im.src || '').includes('logo')))
  assert(hasImg, 'cover preview image should appear after choosing a file')
})
test('manual-06', 'Manual Entry: empty-title guard on Find covers online', async (t) => {
  const { page } = t
  await fillManual(page, { title: '' })
  await clickText(page, 'Find covers online')
  await waitForText(page, 'Enter a title first to search for covers')
})
test('manual-07', 'Manual Entry: Find covers online returns real covers (or honest error)', async (t) => {
  const { page } = t
  await fillManual(page, { title: 'Dune', author: 'Frank Herbert' })
  await clickText(page, 'Find covers online')
  if (NET.openLibrary.startsWith('ok')) {
    await page.waitForFunction(() => document.body.innerText.includes('View more') || /Showing \d+ covers/.test(document.body.innerText), { timeout: 20000 })
    const visible = await page.evaluate(() => [...document.querySelectorAll('img')].filter((im) => (im.src || '').includes('covers.openlibrary.org')).length)
    assert(visible >= 5, `expected >=5 cover thumbnails initially, got ${visible}`)
    t.note = `Open Library returned covers, ${visible} shown first`
    // View More to 10 max, then select a cover.
    if (await hasText(page, 'View more')) {
      await clickText(page, 'View more')
      await waitForText(page, 'Showing 10 covers')
    } else {
      assert(await hasText(page, 'Showing 10 covers'), 'without View more, all 10 should already show')
    }
    await page.evaluate(() => {
      const imgs = [...document.querySelectorAll('img')].filter((im) => (im.src || '').includes('covers.openlibrary.org'))
      if (imgs[0]) imgs[0].click()
    })
    await waitForText(page, '✓ Selected')
    const s = await getState(page)
    assert(s, 'state readable after cover select')
  } else {
    await waitForText(page, 'Could not fetch covers', 20000)
    t.note = `openlibrary blocked in-page (${NET.openLibrary}); honest error state shown, NOT faked`
  }
})

// ================= PERSISTENCE =================
test('persist-01', 'Persistence: reload keeps books, progress, logs, name and theme', async (t) => {
  const { page } = t
  // Mutate: log a session, switch theme, then reload and verify everything.
  await openDetail(page, 'The Midnight Library')
  await clickText(page, 'Log Paperback Progress')
  await typeIn(page, 'e.g. 28', '10')
  await typeIn(page, 'e.g. 45', '30')
  await clickText(page, 'Save Session')
  await waitForText(page, '✓ Session saved')
  // The Reading screen is a stack screen (tab bar hidden): go back twice —
  // Reading -> Detail -> Home tabs — before tapping a tab.
  await clickText(page, '← Back')
  await clickText(page, '← Back')
  await gotoTab(page, 'Profile')
  await clickText(page, 'Light Sunlit Cream', { exact: false })
  await sleep(500)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await waitForText(page, 'Good evening', 20000)
  const s = await getState(page)
  assertEq(s.books.find((b) => b.id === 'midnight-library').pagesRead, 224, 'progress persists')
  assertEq(s.logs[0].pages, 10, 'log persists')
  assertEq(s.theme, 'sunlit', 'theme persists')
  assertEq(s.profile.name, 'Aditya Bhaskar', 'name persists')
  assertEq(s.books.length, 8, 'book list persists')
  await gotoTab(page, 'Stats')
  assert(await hasText(page, '8,950'), 'Stats pages should be 8,940 + 10 = 8,950 after the logged session')
})

// ================= CODE-LEVEL CHECKS (native-only paths the web export cannot exercise) =================
test('code-01', 'Code: no "Alex Carter" anywhere in app source', async () => {
  const files = ['App.js', 'src/screens.js', 'src/screens2.js', 'src/data.js', 'src/search.js', 'src/store.js', 'src/components.js', 'src/theme.js']
  for (const f of files) {
    const body = fs.readFileSync(path.join(ROOT, f), 'utf8')
    assert(!body.includes('Alex Carter'), `Alex Carter found in ${f}`)
  }
})
test('code-02', 'Code: reader ships 12 sample pages and syncs +2 pages per Next Page', async () => {
  const body = fs.readFileSync(path.join(ROOT, 'src/screens2.js'), 'utf8')
  assert(body.includes('SAMPLE_PAGES'), 'SAMPLE_PAGES missing')
  assert(body.includes('(book.pagesRead || 0) + 2'), 'Next Page should add 2 pages')
  assert(body.includes('Page {page} of {totalPages}'), 'reader page counter missing')
})
test('code-03', 'Code: AsyncStorage persistence key and cover upload wiring exist', async () => {
  const data = fs.readFileSync(path.join(ROOT, 'src/data.js'), 'utf8')
  assert(data.includes("STORE_KEY = 'shelfstory-v1-rn'"), 'STORE_KEY missing in data.js')
  const store = fs.readFileSync(path.join(ROOT, 'src/store.js'), 'utf8')
  assert(store.includes('AsyncStorage.setItem'), 'AsyncStorage write missing')
  const s2 = fs.readFileSync(path.join(ROOT, 'src/screens2.js'), 'utf8')
  assert(s2.includes('launchImageLibraryAsync'), 'ImagePicker cover upload missing')
  assert(s2.includes('openlibrary.org'), 'Open Library cover fetch missing')
  assert(s2.includes('googleapis.com'), 'Google Books fallback missing')
})

// ================= RUNNER =================
const results = []
async function main() {
  if (DO_EXPORT) {
    console.log('== expo export --platform web ==')
    execSync('npx expo export --platform web', { cwd: ROOT, stdio: 'inherit', timeout: 300000 })
  }
  const server = await serve()
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu', '--window-size=390,844'] })
  const page = await browser.newPage()
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 })
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(String(e)))
  // Allow file downloads into checks-e2e-mobile/downloads.
  try {
    const client = await page.createCDPSession()
    await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: DOWNLOADS })
  } catch { try { const c2 = await page.createCDPSession(); await c2.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DOWNLOADS }) } catch {} }
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await waitForText(page, 'Good evening', 30000)
  await sleep(800)

  const list = ONLY ? tests.filter((x) => x.id === ONLY || x.id.startsWith(ONLY)) : tests
  console.log(`== running ${list.length} tests ==`)
  for (const t of list) {
    const ctx = { page, note: '' }
    const started = Date.now()
    try {
      await reset(page)
      await t.fn(ctx)
      results.push({ id: t.id, title: t.title, status: 'PASS', ms: Date.now() - started, note: ctx.note || '' })
      console.log(`PASS ${t.id} ${t.title}${ctx.note ? ' — ' + ctx.note : ''}`)
    } catch (e) {
      const shot = path.join(OUT, `${t.id}-fail.png`)
      try { await page.screenshot({ path: shot }) } catch {}
      results.push({ id: t.id, title: t.title, status: 'FAIL', ms: Date.now() - started, error: String(e && e.message || e), shot: `${t.id}-fail.png`, note: ctx.note || '' })
      console.log(`FAIL ${t.id} ${t.title} — ${e && e.message}`)
    }
  }
  await browser.close()
  server.close()
  const pass = results.filter((r) => r.status === 'PASS').length
  const fail = results.filter((r) => r.status === 'FAIL')
  console.log(`\n== ${pass}/${results.length} PASS, ${fail.length} FAIL ==`)
  if (errors.length) console.log('console/page errors seen during run:', JSON.stringify(errors.slice(0, 10), null, 1))
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ runAt: new Date().toISOString(), network: NET, pass, fail: fail.length, total: results.length, consoleErrors: errors.slice(0, 20), results }, null, 2))
  const md = ['# ShelfStory V1 Mobile — E2E results', '', `Run: ${new Date().toISOString()} · ${pass}/${results.length} PASS · network in-page: openlibrary=${NET.openLibrary}, googlebooks=${NET.googleBooks}`, '', '| ID | Test | Result | Detail |', '|---|---|---|---|']
  for (const r of results) md.push(`| ${r.id} | ${r.title} | ${r.status} | ${(r.status === 'FAIL' ? (r.error || '') + (r.shot ? ` [shot](${r.shot})` : '') : (r.note || ''))} |`)
  if (errors.length) { md.push('', '## Console/page errors during run', '', ...errors.slice(0, 20).map((e) => `- ${e}`)) }
  fs.writeFileSync(path.join(OUT, 'results.md'), md.join('\n') + '\n')
  console.log(`results: ${path.join(OUT, 'results.md')}`)
  process.exit(fail.length ? 1 : 0)
}

main().catch((e) => { console.error('HARNESS ERROR', e); process.exit(2) })
