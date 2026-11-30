-- Additive only. Apply after the reviewed Session 01 migration; never at app startup.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
ALTER TABLE "jobs"
 ADD COLUMN "providerjobid" TEXT,
 ADD COLUMN "boardtoken" TEXT,
 ADD COLUMN "department" TEXT,
 ADD COLUMN "employmenttype" TEXT,
 ADD COLUMN "rolecategory" TEXT,
 ADD COLUMN "experiencelevel" TEXT,
 ADD COLUMN "locationeligibility" TEXT,
 ADD COLUMN "documenthash" TEXT,
 ADD COLUMN "embeddingstale" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "jobs_owner_provider_key" ON "jobs"("userid", "source", "boardtoken", "providerjobid");
CREATE INDEX "jobs_owner_source_created_idx" ON "jobs"("userid", "source", "createdat");
ALTER TABLE "users" ADD COLUMN "lastgreenhousefetchat" TIMESTAMP(3);
COMMIT;
