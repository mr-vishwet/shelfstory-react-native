-- ShelfStory migration 001 — profile preferences + stats baseline.
-- Run in the Supabase SQL Editor AFTER the base schema (supabase/schema.sql).
-- Idempotent: every statement uses IF NOT EXISTS, so re-running is safe.
--
-- Adds to public.profiles:
--   goal_total       annual reading goal (books), default 30
--   quote            the reader's quote, shown on the wrap
--   theme            the selected theme id (mahogany / academia /
--                    midnight-green / sunlit / garden)
--   preferences      jsonb: { shelf: {style, sort, density, widgets},
--                    wrap: {topBook, months, quote, source} }
--   stats_hours / stats_pages / stats_streak_days / stats_books_read
--                    the reading-stats baseline the Stats/Home/Profile
--                    screens display (plus activity logged since).
-- The backfill below sets the seed row to the totals the app already
-- ships with, so the screens show the same numbers after the migration
-- as they did before it.

alter table public.profiles
  add column if not exists goal_total integer not null default 30,
  add column if not exists quote text not null default '',
  add column if not exists theme text not null default 'mahogany',
  add column if not exists preferences jsonb not null default '{}',
  add column if not exists stats_hours integer not null default 0,
  add column if not exists stats_pages integer not null default 0,
  add column if not exists stats_streak_days integer not null default 0,
  add column if not exists stats_books_read integer not null default 0;

update public.profiles
set goal_total = 30,
    quote = 'The best books are the ones that find you at the right time',
    stats_hours = 142,
    stats_pages = 8940,
    stats_streak_days = 18,
    stats_books_read = 24
where id = 'aditya';
