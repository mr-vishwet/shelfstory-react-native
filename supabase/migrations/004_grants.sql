-- 004_grants.sql — ShelfStory V1: grant the anon (and authenticated)
-- roles access to every app table.
--
-- Why this exists: the base schema created the tables but never granted
-- privileges. In Postgres, RLS-off tables are still gated by GRANTs, so
-- the anon key got "permission denied for table profiles" (42501) on
-- every read and write, and both apps silently fell back to local-only
-- data. That is why the website and the APK never synced: neither side
-- could read or write the shared tables at all. This grants the table
-- privileges the single-user V1 design already assumes. RLS stays OFF
-- by design (see schema.sql); anyone holding the anon key can
-- read/write these tables, which is the accepted V1 posture.
grant select, insert, update, delete on public.profiles to anon, authenticated;
grant select, insert, update, delete on public.books to anon, authenticated;
grant select, insert, update, delete on public.reading_sessions to anon, authenticated;
grant select, insert, update, delete on public.authors to anon, authenticated;
grant select, insert, update, delete on public.genres to anon, authenticated;
grant select, insert, update, delete on public.book_genres to anon, authenticated;
grant select, insert, update, delete on public.feature_flags to anon, authenticated;
