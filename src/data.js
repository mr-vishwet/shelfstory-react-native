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

// Auto-fetch results on the Add Book screen. These are books NOT already
// in the library, so every one of the four can actually be added — the old
// list duplicated library books, and tapping + Add only ever showed
// "Already in your library". Genre is real per book, never hardcoded.
export const FETCH_RESULTS = [
  { id: 'name-of-the-wind', title: 'The Name of the Wind', author: 'Patrick Rothfuss', pages: 662, source: 'paperback', genre: 'Fantasy' },
  { id: 'educated', title: 'Educated', author: 'Tara Westover', pages: 334, source: 'ebook', genre: 'Biography' },
  { id: 'circe', title: 'Circe', author: 'Madeline Miller', pages: 393, source: 'paperback', genre: 'Fiction' },
  { id: 'hobbit', title: 'The Hobbit', author: 'J.R.R. Tolkien', pages: 310, source: 'ebook', genre: 'Fantasy' },
]

export const PROFILE = {
  name: 'Aditya Bhaskar', bio: 'Slow reader, fast finisher', booksRead: 86, hoursRead: 142,
  streakDays: 18, goalTotal: 30, goalRead: 24, tbrCount: 38, shuffleWaiting: 12,
  readingCount: 3, readCount: 86, favoritesCount: 12, pagesReadTotal: 8940,
  favoriteGenre: 'Sci-Fi', topBook: 'Project Hail Mary', topAuthor: 'Andy Weir',
  mostReadMonth: 'September', quote: 'The best books are the ones that find you at the right time',
  sourceSplit: { ebookBooks: 14, ebookHours: 86, paperbackBooks: 10, paperbackHours: 56 },
}

export const MONTHLY_BOOKS = [
  { m: 'Jan', n: 1 }, { m: 'Feb', n: 2 }, { m: 'Mar', n: 2 }, { m: 'Apr', n: 1 },
  { m: 'May', n: 3 }, { m: 'Jun', n: 2 }, { m: 'Jul', n: 2 }, { m: 'Aug', n: 2 },
  { m: 'Sep', n: 3 }, { m: 'Oct', n: 2 }, { m: 'Nov', n: 2 }, { m: 'Dec', n: 2 },
]

export const GENRES = [
  { name: 'Fiction', pct: 45, color: '#D96C4F' },
  { name: 'Self Help', pct: 25, color: '#8B5E34' },
  { name: 'Sci-Fi', pct: 20, color: '#5b7a4a' },
  { name: 'Biography', pct: 10, color: '#c9a86a' },
]

export const WEEK_MINUTES = [42, 35, 58, 20, 47, 65, 38]
export const TODAY_MINUTES = 42
export const STORE_KEY = 'shelfstory-v1-rn'
export const INITIAL_STATE = {
  books: INITIAL_BOOKS,
  theme: 'mahogany',
  profile: { name: 'Aditya Bhaskar', bio: 'Slow reader, fast finisher' },
  wrap: { topBook: true, months: true, quote: true, source: true },
  shelf: { style: 'wood', sort: 'recent', density: 'comfortable', widgets: { reading: true, streak: true, goal: true, shuffle: true } },
  logs: [
    { bookId: 'project-hail-mary', date: '2026-12-27', pages: 28, minutes: 45 },
    { bookId: 'midnight-library', date: '2026-12-26', pages: 22, minutes: 38 },
  ],
  minutesRead: 0,
  extraPages: 0,
  extraBooksRead: 0,
}
