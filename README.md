# ShelfStory — React Native (Expo)

ShelfStory V1, personal use only. The same app as the React web version in
`~/workspace/shelfstory-react/`, rebuilt for Android and iOS with Expo
(managed workflow) and React Navigation.

## Screens

Bottom tabs, only five: Home, My Library, Shuffle, Stats, Profile.

- **Home Dashboard Shelf** — customizable: Wood / Minimal Grid / Spines,
  sort by Recently Added / Rating / Pages, density, show/hide widgets
  (Currently Reading, Streak, Goal, TBR Shuffle).
- **Add Book** — search auto-fetches 4 results (cover, author, pages,
  Free Ebook / Paperback), plus a Manual Entry button.
- **Manual Entry** — full form: Title/Author required, pages, status,
  rating, genre, source, dates, minutes, private notes, cover upload,
  and an online cover finder (Open Library, 5 covers first, View More to
  a maximum of 10 total).
- **Book Detail** — cover, rating, tags, summary, progress, status pills,
  Reading Source, private notes.
- **Currently Reading + Log Session** — Free Ebook reader with a live
  timer and page-turn auto-sync; Paperback manual log (pages + minutes).
- **Analytics Dashboard** — 24 books, 18 day streak, 142 hours,
  8,940 pages, monthly chart, genre breakdown, streak heatmap, Top 5.
- **TBR Shuffle** — dark spotlight stage, reveals Dune.
- **My Shelves & Lists** — All / TBR / Currently Reading / Read /
  Favorites, Free Ebook / Paperback filter.
- **Profile + 2026 Reading Wrap** — Aditya Bhaskar, goal 24 of 30, wrap,
  and the theme selector with all 5 themes.

## Themes

One theme file: `src/data.js` (`THEMES`) + `src/theme.js`. The 5 final
themes — Dark Mahogany Fireplace, Dark Grand Academia, Dark Midnight
Green, Light Sunlit Cream, Light Cozy Garden — use the real theme photos
in `src/assets/themes/` and the official logo in `src/assets/logo.png`.
Glass cards are a semi-transparent layer plus `expo-blur` (React Native
has no real CSS backdrop blur). Colours: cream `#FFF6E9`, ink `#191410`,
brown `#8B5E34`, terracotta `#D96C4F`. Fonts: Playfair Display + Inter,
loaded with `expo-font` from `src/assets/fonts/`.

## Data

All books and numbers live in one file, `src/data.js` — replace
`INITIAL_BOOKS` there to replace the library. Dune and Project Hail Mary
are reference/dummy data only; the user will supply his real book list
later. State persists with AsyncStorage (`shelfstory-v1-rn`).

## Run it

```
npm install
npx expo start
```

Then scan the QR code with Expo Go (Android / iOS), or press `a` for
Android emulator, `i` for iOS simulator (macOS only).

```
npx expo export   # production bundle, verifies the app builds
```

iOS builds need macOS or EAS Build (`npx eas-cli build`); Android can
also be built with EAS Build. No social features, no clubs, no feed —
V1 is personal use only.
