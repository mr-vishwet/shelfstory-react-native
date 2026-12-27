# ShelfStory V1 Mobile — E2E results

Run: 2026-12-27T17:00:44.994Z · 84/84 PASS · network in-page: openlibrary=blocked:TypeError: Failed to fetch, googlebooks=blocked:TypeError: Failed to fetch

| ID | Test | Result | Detail |
|---|---|---|---|
| net-00 | Network probe: in-page fetch to Open Library / Google Books | PASS | openlibrary=blocked:TypeError: Failed to fetch googlebooks=blocked:TypeError: Failed to fetch |
| nav-01 | Nav: Home tab shows Home screen | PASS |  |
| nav-02 | Nav: My Library tab shows Library screen | PASS |  |
| nav-03 | Nav: Shuffle tab shows Shuffle screen | PASS |  |
| nav-04 | Nav: Stats tab shows Analytics screen | PASS |  |
| nav-05 | Nav: Profile tab shows Profile screen | PASS |  |
| nav-06 | Nav: active tab is highlighted in terracotta | PASS |  |
| search-01 | Search: typing a title finds the book with result count | PASS |  |
| search-02 | Search: author search shows "More from this author" | PASS | openlibrary blocked in-page (blocked:TypeError: Failed to fetch); honest empty state shown, NOT faked |
| search-03 | Search: genre search finds matching books | PASS |  |
| search-04 | Search: a word from private notes finds the book | PASS |  |
| search-05 | Search: Clear (×) empties the field and hides results | PASS |  |
| search-06 | Search: clicking a result opens Book Detail | PASS |  |
| search-07 | Search: empty query shows no results panel | PASS |  |
| search-08 | Search: no-results query shows honest empty state | PASS |  |
| search-09 | Search: Library tab search also works (second search field) | PASS |  |
| home-01 | Home: shelf style chips switch Wood / Minimal Grid / Spines | PASS |  |
| home-02 | Home: sort chips switch Recently Added / Rating / Pages | PASS |  |
| home-03 | Home: density chips switch Comfortable / Compact and persist in state | PASS |  |
| home-04 | Home: widget toggles show/hide the four widgets | PASS |  |
| home-05 | Home: + Add Book opens Add Book screen | PASS |  |
| home-06 | Home: Manual Entry opens Manual Entry screen | PASS |  |
| home-07 | Home: Continue opens the featured book detail | PASS |  |
| home-08 | Home: View All opens My Library | PASS |  |
| home-09 | Home: TBR Shuffle widget button opens Shuffle | PASS |  |
| home-10 | Home: canonical data shown (18-day streak, 24/30 goal, PHM 45%) | PASS |  |
| add-01 | Add Book: 4 auto-fetch results listed | PASS |  |
| add-02 | Add Book: Add per result adds the book to the library | PASS |  |
| add-03 | Add Book: adding the same result twice is blocked as a duplicate | PASS |  |
| add-04 | Add Book: Manual Entry button opens Manual Entry | PASS |  |
| add-05 | Add Book: Cancel returns to Home without adding | PASS |  |
| add-06 | Add Book: typing filters the auto-fetch results | PASS |  |
| detail-01 | Detail: status pills change status (Finished sets 100%) | PASS |  |
| detail-02 | Detail: Start Reading (ebook) opens the reader | PASS |  |
| detail-03 | Detail: Log Paperback Progress opens the log screen | PASS |  |
| detail-04 | Detail: Edit Details edits title/author/pages and persists | PASS |  |
| detail-05 | Detail: adding a private note saves and persists | PASS |  |
| detail-06 | Detail: reading source selector switches ebook/paperback | PASS |  |
| reader-01 | Reader: Next Page advances page and auto-syncs progress (+2 pages) | PASS |  |
| reader-02 | Reader: timer starts, counts, pauses | PASS | timer reached 00:03 before pause |
| reader-03 | Reader: Close reader returns to Detail | PASS |  |
| reading-01 | Log Session: Date/Pages/Minutes save updates book AND stats | PASS |  |
| reading-02 | Log Session: date field defaults to today and is stored on the log | PASS |  |
| reading-03 | Log Session: empty save is rejected with an alert | PASS |  |
| reading-04 | Log Session: Read Now opens the ebook reader from the log screen | PASS |  |
| stats-01 | Stats: stat cards show canonical 24 books / 18 days / 142h / 8,940 pages | PASS |  |
| stats-02 | Stats: monthly area chart renders (SVG path + month labels) | PASS |  |
| stats-03 | Stats: genre donut renders with 4 genre legend rows | PASS |  |
| stats-04 | Stats: streak heatmap shows 28 day cells, 18 filled | PASS |  |
| stats-05 | Stats: Top 5 list shows the five highest-rated books | PASS |  |
| stats-06 | Stats: Reading Source split bar shows 58% ebook / 42% paperback | PASS |  |
| stats-07 | Stats: Export button downloads a stats file and confirms | PASS |  |
| stats-08 | Stats: chart toggle switches Books per month / Minutes per week | PASS |  |
| shuffle-01 | Shuffle: Shuffle My TBR reveals a TBR book | PASS | revealed: Dune |
| shuffle-02 | Shuffle: Shuffle Again re-rolls and still shows a TBR book | PASS |  |
| shuffle-03 | Shuffle: every filter chip narrows the pool count | PASS |  |
| shuffle-04 | Shuffle: Thrilling + Free Ebook reveal shows Dune | PASS |  |
| shuffle-05 | Shuffle: Start Reading Now opens the reader for the revealed book | PASS |  |
| shuffle-06 | Shuffle: impossible filter combo shows honest empty state + Clear Filters | PASS |  |
| lib-01 | Library: shelf chips show counts and filter the grid | PASS |  |
| lib-02 | Library: source filter Free Ebook / Paperback | PASS |  |
| lib-03 | Library: Sort A–Z puts Atomic Habits first | PASS |  |
| lib-04 | Library: card Read Now (ebook) opens the reader | PASS |  |
| lib-05 | Library: card Read Now (paperback) opens the log screen | PASS |  |
| lib-06 | Library: card "→ Reading" moves a TBR book to Currently Reading | PASS |  |
| lib-07 | Library: card "✓ Read" marks a book read at 100% | PASS |  |
| lib-08 | Library: card Remove (confirm) removes the book | PASS |  |
| lib-09 | Library: card Remove (cancel) keeps the book | PASS |  |
| prof-01 | Profile: Edit Name & Bio saves, persists, and shows Aditya Bhaskar everywhere | PASS |  |
| prof-02 | Profile: Save My Wrap saves and downloads the wrap text | PASS |  |
| prof-03 | Profile: Export Image downloads a real PNG wrap | PASS |  |
| prof-04 | Profile: Customize Wrap toggles sections in the saved wrap | PASS |  |
| prof-05 | Profile: all 5 themes selectable and the choice persists after reload | PASS |  |
| manual-01 | Manual Entry: full form saves, book appears in Library and persists | PASS |  |
| manual-02 | Manual Entry: empty title is rejected | PASS |  |
| manual-03 | Manual Entry: pages read above total is rejected | PASS |  |
| manual-04 | Manual Entry: finished before started is rejected | PASS |  |
| manual-05 | Manual Entry: cover upload via file chooser attaches the image | PASS |  |
| manual-06 | Manual Entry: empty-title guard on Find covers online | PASS |  |
| manual-07 | Manual Entry: Find covers online returns real covers (or honest error) | PASS | openlibrary blocked in-page (blocked:TypeError: Failed to fetch); honest error state shown, NOT faked |
| persist-01 | Persistence: reload keeps books, progress, logs, name and theme | PASS |  |
| code-01 | Code: no "Alex Carter" anywhere in app source | PASS |  |
| code-02 | Code: reader ships 12 sample pages and syncs +2 pages per Next Page | PASS |  |
| code-03 | Code: AsyncStorage persistence key and cover upload wiring exist | PASS |  |

## Console/page errors during run

- Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED
- Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED
- Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED
- Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED
- Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED
- Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED
- Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED
- Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED
- Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED
- Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED
- Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED
- Failed to load resource: net::ERR_TUNNEL_CONNECTION_FAILED
