-- PREPARED ONLY. Review the live migration baseline and back up before applying.
-- Existing globally unique URLs imply the new uniqueness checks cannot introduce duplicates.
-- Keep nullable legacy ownership and every existing record/identifier unchanged.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
ALTER TABLE "jobs" ADD COLUMN "lastfetchedat" TIMESTAMP(3),
                   ADD COLUMN "providerupdatedat" TIMESTAMP(3);
CREATE UNIQUE INDEX "jobs_userid_url_key" ON "jobs"("userid", "url");
-- Prisma cannot express this partial index. Preserve uniqueness for unowned legacy rows.
CREATE UNIQUE INDEX "jobs_unowned_url_key" ON "jobs"("url") WHERE "userid" IS NULL;
CREATE INDEX "jobs_userid_createdat_idx" ON "jobs"("userid", "createdat");
DROP INDEX "jobs_url_key";
COMMIT;
