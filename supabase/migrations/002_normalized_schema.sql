-- ShelfStory migration 002 — normalized schema (authors / genres).
-- Run in the Supabase SQL Editor AFTER migration 001. Idempotent:
-- every statement uses IF NOT EXISTS / ON CONFLICT, so re-running is safe.
--
-- What changes:
--   authors (id, name)         one row per author; books.author_id -> authors.id
--   genres (id, name)          one row per genre; book_genres links books
--   book_genres (book_id, genre_id)  junction: a book's tag list, i.e.
--                    every genre the book belongs to (its primary genre
--                    is the first tag).
--   books gains: author_id uuid, favorite boolean, summary text,
--                    external_ids jsonb (reader references: olEditionKey,
--                    ocaid, googleBooksId, isbn).
--
-- What is KEPT on purpose (do not drop):
--   books.author and books.genre stay as read-compatible cache columns.
--   The web app still reads/writes them, and the mobile app keeps them
--   in sync on every save. Dropping them would break the live web app.
--   The normalized tables are the source of truth on mobile; the text
--   columns are the compatibility cache.
--
-- Existing data is MIGRATED, not dropped: distinct authors and genres
-- are split out of the flat books table, the junction rows are built,
-- author_id is backfilled, and per-book reading totals are backfilled
-- from reading_sessions.

create table if not exists public.authors (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.genres (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.book_genres (
  book_id text not null references public.books (id) on delete cascade,
  genre_id uuid not null references public.genres (id) on delete cascade,
  primary key (book_id, genre_id)
);

alter table public.books
  add column if not exists author_id uuid references public.authors (id),
  add column if not exists favorite boolean not null default false,
  add column if not exists summary text not null default '',
  add column if not exists external_ids jsonb not null default '{}';

-- Split the existing flat data out into the new tables.
insert into public.authors (name)
select distinct author from public.books
where author is not null and author <> ''
on conflict (name) do nothing;

insert into public.genres (name)
select distinct genre from public.books
where genre is not null and genre <> ''
on conflict (name) do nothing;

insert into public.book_genres (book_id, genre_id)
select b.id, g.id from public.books b
join public.genres g on g.name = b.genre
on conflict do nothing;

update public.books b
set author_id = a.id
from public.authors a
where a.name = b.author and b.author_id is null;

-- Backfill per-book reading totals from the sessions already stored.
update public.books b
set minutes_read = coalesce((
  select sum(minutes_spent) from public.reading_sessions s where s.book_id = b.id
), 0);

update public.books b
set date_started = (
  select min(date) from public.reading_sessions s where s.book_id = b.id
)
where b.date_started is null;

update public.books b
set date_finished = (
  select max(date) from public.reading_sessions s where s.book_id = b.id
)
where b.status = 'read' and b.date_finished is null;
