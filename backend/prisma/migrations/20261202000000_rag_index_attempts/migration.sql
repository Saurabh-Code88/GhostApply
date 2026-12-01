-- Preparation only: apply to an existing database only after separate approval.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE TABLE public.rag_index_attempts (
 jobid TEXT PRIMARY KEY REFERENCES public.jobs(id),
 fingerprint TEXT NOT NULL,
 processingversion TEXT NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 6),
 nextattemptat TIMESTAMPTZ NOT NULL DEFAULT now(),
 failed BOOLEAN NOT NULL DEFAULT false,
 code TEXT,
 updatedat TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMIT;
