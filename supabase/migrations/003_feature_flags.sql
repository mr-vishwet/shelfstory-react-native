-- ShelfStory migration 003 — feature flags (remote config).
-- Run in the Supabase SQL Editor AFTER migration 002. Idempotent:
-- every statement uses IF NOT EXISTS / ON CONFLICT, so re-running is safe.
--
-- feature_flags is the app's remote config, on Supabase - no new
-- service. The user toggles flags directly in the Supabase dashboard
-- Table Editor; there is no admin screen in V1 (one can come later).
--   key         flag name, e.g. 'reader_enabled'
--   enabled     on / off switch
--   value       jsonb for non-boolean config (numbers, text); null when
--               the flag is a plain on/off switch
--   description what the flag gates, for the person toggling it
--   updated_at  last change
--
-- HONEST LIMIT (say this to the user, do not oversell): a flag can only
-- switch on/off or configure behaviour the shipped code ALREADY
-- supports. A brand-new screen or a brand-new feature still needs a
-- new build - flags cannot ship new code.

create table if not exists public.feature_flags (
  key text primary key,
  enabled boolean not null default true,
  value jsonb,
  description text not null default '',
  updated_at timestamptz not null default now()
);

insert into public.feature_flags (key, enabled, value, description)
values
  ('reader_enabled', true, null,
   'In-app online reader (WebView to the book''s online copy). Off hides every Read Now / Start Reading entry.'),
  ('reset_stats_enabled', true, null,
   'Reset Stats button on the Analytics Dashboard. Off hides the button; stats can then only be changed by reading.'),
  ('online_search_enabled', true, null,
   '“From the web” live book search (Open Library / Google Books). Off leaves library-only search; the web section shows a note instead.')
on conflict (key) do nothing;
