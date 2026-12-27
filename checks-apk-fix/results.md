# ShelfStory mobile — native/APK fix pass: verification

Run: 2026-12-27 ~22:30 IST. Expo web export at 390x844 in headless
Chromium, harness `checks-apk-fix/shot-apkfix.mjs`. No Android emulator
exists on this VM; no native run was made and none is claimed. Native-only
behaviour (hardware back, safe-area insets, keyboard resize, image-picker
permissions, AppState pause, native share sheet) is verified by code
inspection + the web-export render of the same code paths.

## What changed (source)

- `App.js` — `SafeAreaProvider` at the root; `StatusBar` style follows
  the theme (light on dark themes); tab bar height/padding now use the
  bottom safe-area inset so it clears the Android gesture bar.
- `src/screens.js` — `Screen` now wraps every screen in
  `KeyboardAvoidingView` (iOS padding, Android window resize) with
  `keyboardShouldPersistTaps="handled"`, and pads content by the
  top/bottom safe-area insets. Library's Remove confirmation is
  dismissed by the Android hardware back button instead of popping the
  screen. Stats Export now writes the file and opens the system share
  sheet on native (was web-only with a "available on web" message).
- `src/screens2.js` — Cover picker requests media-library permission
  first and explains a denial; the picked image is copied into the
  app's own documents folder on native so a cache purge cannot lose the
  cover. Cover-finder thumbnails fall back to a title tile on error and
  its Retry is now a real 44px button. Reader timer pauses itself via an
  `AppState` listener when the app backgrounds, with a note on return.
  Empty Add Note now shows a hint instead of a silent no-op.
- `src/components.js` — `Cover` renders the title tile behind the
  remote image: loading shows the tile, a failed load keeps it — no
  broken-image box. `Btn` gains a `disabled` prop (dimmed, press
  blocked). `ConfirmModal` respects safe-area insets.
- `src/search.js` — (a) web books carry the Open Library edition key
  (`cover_edition_key`); opening the Add chooser fetches the Edition
  record for exact pages and pre-fills a new "Pages (optional)" field.
  (b) the Add chooser no longer pre-selects Paperback: with nothing
  chosen, Add to Library is disabled and shows "Choose Free Ebook or
  Paperback first." Global search clears on Android hardware back
  (focused screen only); otherwise the event falls through to React
  Navigation's stack back. Web-row covers use the same tile-behind-image
  fallback. Search placeholder shortened so it no longer clips at 390px.
- `checks-search-real-api/shot-search.mjs` — intercepts Edition-record
  lookups with the real canned page counts (Robin Hood 296, Monk 224,
  Assassin's Apprentice 285) and exercises the new chooser behaviour.

## Verification

- `npx expo export --platform android`: PASS (baseline also passed).
- `npx expo export --platform web`: PASS.
- `checks-search-real-api/shot-search.mjs`: **28/28 PASS** online
  (intercepted real OL payloads), **4/4 PASS** offline. New checks:
  edition lookup fills 296 pages, disabled Add to Library does not
  navigate, added book starts at "0 of 296 pages", not 0.
- `scripts/e2e-mobile.mjs --no-export`: **84/84 PASS** (persist-01
  included: books/progress/logs/name/theme survive reload under store
  key `shelfstory-v1-rn`).
- `checks-apk-fix/shot-apkfix.mjs`: all checks true, zero console/page
  errors. Screenshots 01–15 in this folder, each eye-checked:
  Home (safe-area top, Playfair, tab bar clear), Manual Entry form +
  cover section, Cover Finder (10 real Dune covers after View More),
  Detail + empty-note hint, Reader + timer running (00:04),
  Stats + export confirmation, Profile + wrap, Search chooser
  (296 pages prefilled, disabled Add to Library, hint visible).

## Not verified on a real phone (no emulator on this VM)

- Hardware back through the stack on a physical Android device
  (React Navigation handles stack back by default; the custom handlers
  added here cover only the modal and the active-search cases).
- The native photo picker permission prompt, the native share sheet,
  and the AppState pause on a real backgrounding — code paths only.
- Live Open Library fetch from a device (proxy blocks it in headless
  Chromium only; curl and the intercepted harness confirm the payloads).
- Google Books fallback with a real payload: Google Books returns
  HTTP 429 from curl here, so the fallback is exercised only as far as
  "both fail → honest error state", as before.
