-- Runtime initDB remains a fallback for older installations.
CREATE EXTENSION IF NOT EXISTS vector;
ALTER TABLE "resumes" ADD COLUMN IF NOT EXISTS "embedding" vector(384);
ALTER TABLE "jobs" ADD COLUMN IF NOT EXISTS "embedding" vector(384);
