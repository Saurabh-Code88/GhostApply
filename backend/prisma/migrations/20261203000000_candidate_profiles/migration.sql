-- Additive and intentionally not applied to the existing local database in Session 06C.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE TABLE public.candidate_profiles (
  userid TEXT PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  confirmed JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(confirmed) = 'object'),
  updatedat TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
COMMIT;
