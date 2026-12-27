# ShelfStory mobile — global search with real web results: verification

Run: 2026-12-27 ~21:00 IST. Expo web export at 390x844 in headless
Chromium. No Android emulator exists on this VM; no native test was run.

## What was verified

Harness: `shot-search.mjs` (serves `dist/` on 127.0.0.1:4174).
The VM's egress proxy refuses the headless browser's CONNECT tunnels, so
live Open Library / Google Books fetches fail in Chromium only — curl
works, and the same fetch works on a real device. The catalogue requests
are therefore intercepted and answered with the REAL Open Library
payloads captured via curl into `ol-*.json`, and real cover bytes from
`covers/` (117 JPGs, all downloaded from covers.openlibrary.org). Nothing
is invented. A second pass (`--offline`) makes every catalogue request
fail with HTTP 503 to verify the honest error state.

## Results

- Online (intercepted real payloads): **28/28 PASS** as of the
  2026-12-27 APK fix pass (was 22/22), zero console errors
  (`results.json`). "Robin" shows `No books in your library match
  "Robin".` followed by FROM THE WEB / Real books online: Robin Hood
  (Howard Pyle, 1883), The Monk Who Sold His Ferrari (Robin S. Sharma,
  1996), Assassin's Apprentice (Robin Hobb, 1995), The 5 a.m. Club
  (Robin S. Sharma, 2018), all with real covers and "via Open Library".
  + Add opens the Free Ebook / Paperback chooser (nothing pre-selected
  since the fix pass — Add to Library is disabled until a source is
  chosen, with the hint "Choose Free Ebook or Paperback first."),
  the chooser fetches the Edition record for exact pages ("Pages
  (optional)" prefilled with 296 for Robin Hood), Add to Library opens
  Book Detail at "0 of 296 pages", and re-searching shows the added
  book as "✓ In Library" under "More from Howard Pyle".
  "Robin Sharma", "Dune" (More from Frank Herbert + Dune Messiah),
  "Andy Weir" (More from Andy Weir + The Martian), "Atomic Habits"
  (More from James Clear), "Sapiens" (More from Yuval Noah Harari) all
  return real web books. "zzzzzqqq" shows honest empty states in both
  sections.
- Offline: **4/4 PASS** (`results-offline.json`). "Robin" and "Andy Weir"
  both show "Could not reach the book catalogue right now — check your
  connection and try again." with a Retry button.
- Existing e2e search suite (`scripts/e2e-mobile.mjs --only=search-`):
  **9/9 PASS** (search-01..09, incl. updated search-02/search-08
  expectations for the new honest states).
- `npx expo export --platform web`: passes. `npx expo export
  --platform android`: passes (writes only metadata.json to dist/;
  note both exports share dist/, so the last export wins — dist/
  currently holds the web build).

## Not verified live in this sandbox

- Google Books fallback with a real payload: Google Books returns
  HTTP 429 (quota exceeded for the shared proxy project) from curl, so
  no real Google Books payload could be captured. The fallback code
  path exists and is exercised only as far as "both fail → error state".
  On a real device (no shared-proxy quota) it will run when Open
  Library returns nothing or fails.
- Live in-browser Open Library fetch (proxy blocks CONNECT in headless
  Chromium) and any native Android run (no emulator on this VM).

## Known wart — FIXED 2026-12-27 (mobile APK fix pass)

Open Library search almost never returns a page count
(`number_of_pages_median` was null in every captured doc), so a book
added from the web usually started at 0 pages ("0 of 0 pages" on
Detail) until its pages were set via Edit Details. Fixed in
`src/search.js`: web results now carry the edition key
(`cover_edition_key`), and opening the Add chooser fetches that
Edition record (`/books/<OLID>.json`) for the exact page count,
pre-filling a new "Pages (optional)" field the reader can correct or
leave blank. Verified end to end: Robin Hood's edition record returns
296 pages and the added book opens at "0 of 296 pages". The harness
intercepts the Edition lookup with the real canned counts (Robin Hood
296, Monk 224, Assassin's Apprentice 285). Detail in
`../checks-apk-fix/results.md`.
