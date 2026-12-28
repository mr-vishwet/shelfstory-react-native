// ShelfStory V1 - canonical data. Dune and Project Hail Mary are
// reference/dummy data only; the user will supply his real book list
// later. Replace INITIAL_BOOKS in this one file to replace the library.
export const THEMES = [
  { id: 'mahogany', name: 'Dark Mahogany Fireplace', image: require('./assets/themes/mahogany.webp'), dark: true },
  { id: 'academia', name: 'Dark Grand Academia', image: require('./assets/themes/academia.webp'), dark: true },
  { id: 'midnight-green', name: 'Dark Midnight Green', image: require('./assets/themes/midnight-green.jpg'), dark: true },
  { id: 'sunlit', name: 'Light Sunlit Cream', image: require('./assets/themes/sunlit.webp'), dark: false },
  { id: 'garden', name: 'Light Cozy Garden', image: require('./assets/themes/garden.webp'), dark: false },
]

export const COVERS = {
  'project-hail-mary': require('./assets/covers/project-hail-mary.jpg'),
  'midnight-library': require('./assets/covers/midnight-library.jpg'),
  'atomic-habits': require('./assets/covers/atomic-habits.jpg'),
  dune: require('./assets/covers/dune.jpg'),
  sapiens: require('./assets/covers/sapiens.jpg'),
  alchemist: require('./assets/covers/alchemist.jpg'),
  ikigai: require('./assets/covers/ikigai.jpg'),
  'deep-work': require('./assets/covers/deep-work.jpg'),
}

export const INITIAL_BOOKS = [
  { id: 'project-hail-mary', title: 'Project Hail Mary', author: 'Andy Weir', pages: 476, pagesRead: 214, rating: 4.6, genre: 'Sci-Fi', source: 'ebook', status: 'reading', favorite: true, cover: 'project-hail-mary', tags: ['Sci-Fi'], summary: 'A lone astronaut wakes up on a desperate, last-chance mission to save Earth. Witty, high-stakes, and deeply human.', notes: ['Loved the Rocky chapter, so funny and smart.'] },
  { id: 'midnight-library', title: 'The Midnight Library', author: 'Matt Haig', pages: 304, pagesRead: 214, rating: 4.5, genre: 'Fiction', source: 'paperback', status: 'reading', favorite: false, cover: 'midnight-library', tags: ['Fiction', 'Fantasy', 'Contemporary'], summary: 'Between life and death there is a library, and within it the shelves go on for ever. Every book provides a chance to try another life.', notes: ['The library between life and death got me thinking all evening.'] },
  { id: 'atomic-habits', title: 'Atomic Habits', author: 'James Clear', pages: 320, pagesRead: 96, rating: 4.8, genre: 'Self Help', source: 'paperback', status: 'reading', favorite: false, cover: 'atomic-habits', tags: ['Self Help'], summary: 'Tiny changes, remarkable results. An easy and proven way to build good habits and break bad ones.', notes: [] },
  { id: 'dune', title: 'Dune', author: 'Frank Herbert', pages: 688, pagesRead: 0, rating: 4.8, genre: 'Sci-Fi', source: 'ebook', status: 'tbr', favorite: false, cover: 'dune', tags: ['Sci-Fi'], summary: 'Set on the desert planet Arrakis, Dune is the story of Paul Atreides, heir to a noble family tasked with ruling an inhospitable world.', notes: [] },
  { id: 'sapiens', title: 'Sapiens', author: 'Yuval Noah Harari', pages: 443, pagesRead: 443, rating: 4.7, genre: 'Biography', source: 'paperback', status: 'read', favorite: true, cover: 'sapiens', tags: ['Biography'], summary: 'A brief history of humankind, from the Stone Age to the age of AI, and how stories made us who we are.', notes: ['Finished in September. The wheat chapter changed how I think.'] },
  { id: 'alchemist', title: 'The Alchemist', author: 'Paulo Coelho', pages: 208, pagesRead: 0, rating: null, genre: 'Fiction', source: 'paperback', status: 'tbr', favorite: false, cover: 'alchemist', tags: ['Fiction'], summary: 'A shepherd boy follows his dream and learns to listen to his heart.', notes: [] },
  { id: 'ikigai', title: 'Ikigai', author: 'Héctor García', pages: 208, pagesRead: 0, rating: null, genre: 'Self Help', source: 'ebook', status: 'tbr', favorite: false, cover: 'ikigai', tags: ['Self Help'], summary: 'The Japanese secret to a long and happy life.', notes: [] },
  { id: 'deep-work', title: 'Deep Work', author: 'Cal Newport', pages: 304, pagesRead: 0, rating: null, genre: 'Self Help', source: 'paperback', status: 'tbr', favorite: false, cover: 'deep-work', tags: ['Self Help'], summary: 'Rules for focused success in a distracted world.', notes: [] },
]

export const PROFILE = {
  name: 'Aditya Bhaskar', bio: 'Slow reader, fast finisher', booksRead: 86, hoursRead: 142,
  streakDays: 18, goalTotal: 30, goalRead: 24, tbrCount: 38, shuffleWaiting: 12,
  readingCount: 3, readCount: 86, favoritesCount: 12, pagesReadTotal: 8940,
  favoriteGenre: 'Sci-Fi', topBook: 'Project Hail Mary', topAuthor: 'Andy Weir',
  mostReadMonth: 'September', quote: 'The best books are the ones that find you at the right time',
  sourceSplit: { ebookBooks: 14, ebookHours: 86, paperbackBooks: 10, paperbackHours: 56 },
}

// NOTE: PROFILE above is only the seed baseline the stats fall back to
// (see statsOf in store.js). Screens must NOT display PROFILE.* values
// directly - every displayed number is derived from live state in
// src/derived.js (or from state itself). The old hardcoded display
// tables (MONTHLY_BOOKS, GENRES, WEEK_MINUTES, TODAY_MINUTES and the
// FETCH_RESULTS suggestion list) were deleted for that reason: the Add
// Book screen now searches the live catalogue instead of a fixed list.

export const STORE_KEY = 'shelfstory-v1-rn'
export const INITIAL_STATE = {
  books: INITIAL_BOOKS,
  theme: 'mahogany',
  profile: { name: 'Aditya Bhaskar', bio: 'Slow reader, fast finisher', goalTotal: 30, quote: 'The best books are the ones that find you at the right time' },
  wrap: { topBook: true, months: true, quote: true, source: true },
  shelf: { style: 'wood', sort: 'recent', density: 'comfortable', widgets: { reading: true, streak: true, goal: true, shuffle: true } },
  logs: [
    { bookId: 'project-hail-mary', date: '2026-12-27', pages: 28, minutes: 45 },
    { bookId: 'midnight-library', date: '2026-12-26', pages: 22, minutes: 38 },
  ],
  minutesRead: 0,
  extraPages: 0,
  extraBooksRead: 0,
  // Baseline reading stats. These start at the canonical totals in
  // PROFILE above and are what the Stats, Home and Profile screens
  // display (plus activity logged since, via minutesRead/extraPages).
  // "Reset stats" zeroes this object; the books themselves are untouched.
  // Older saved states without this key fall back to the PROFILE values
  // (see statsOf in store.js).
  stats: { hours: PROFILE.hoursRead, pages: PROFILE.pagesReadTotal, streakDays: PROFILE.streakDays, booksRead: PROFILE.goalRead },
}
