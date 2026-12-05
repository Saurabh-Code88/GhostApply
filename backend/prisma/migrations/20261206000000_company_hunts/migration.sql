BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
CREATE TABLE company_sources (
 id TEXT PRIMARY KEY, userid TEXT NOT NULL REFERENCES users(id), provider TEXT NOT NULL CHECK(provider IN ('greenhouse','lever','ashby')),
 region TEXT NOT NULL DEFAULT 'global', boardtoken TEXT NOT NULL CHECK(boardtoken ~ '^[a-zA-Z0-9_-]{1,80}$'), canonicalkey TEXT NOT NULL,
 label TEXT, provenance TEXT NOT NULL DEFAULT 'user_supplied', enabled BOOLEAN NOT NULL DEFAULT true, revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
 removedat TIMESTAMPTZ, validationstatus TEXT NOT NULL DEFAULT 'unvalidated', validatedat TIMESTAMPTZ, failurecode TEXT,
 lastsuccessat TIMESTAMPTZ, lastnewjobs INTEGER NOT NULL DEFAULT 0, createdat TIMESTAMPTZ NOT NULL DEFAULT now(), updatedat TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(userid,provider,region,boardtoken), UNIQUE(id,userid),
 CHECK(region='global' OR provider='lever' AND region='eu'), CHECK(canonicalkey=provider||':'||region||':'||boardtoken)
);
CREATE TABLE hunt_runs (
 id TEXT PRIMARY KEY, userid TEXT NOT NULL REFERENCES users(id), requestkey TEXT NOT NULL, selectionhash TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','cancelling','succeeded','partial','failed','cancelled')),
 cancelrequested BOOLEAN NOT NULL DEFAULT false, leasetoken TEXT, leaseuntil TIMESTAMPTZ, attempts INTEGER NOT NULL DEFAULT 0,
 deadlineat TIMESTAMPTZ NOT NULL DEFAULT now()+interval '15 minutes', createdat TIMESTAMPTZ NOT NULL DEFAULT now(), startedat TIMESTAMPTZ, finishedat TIMESTAMPTZ,
 failurecode TEXT, UNIQUE(userid,requestkey), UNIQUE(id,userid)
);
CREATE UNIQUE INDEX hunts_one_active_global ON hunt_runs ((1)) WHERE status IN ('queued','running','cancelling');
CREATE TABLE source_fetch_runs (
 id TEXT PRIMARY KEY, huntid TEXT NOT NULL, sourceid TEXT NOT NULL, userid TEXT NOT NULL, revision INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','succeeded','failed','skipped','cancelled')),
 attempts INTEGER NOT NULL DEFAULT 0, retrieved INTEGER NOT NULL DEFAULT 0, invalid INTEGER NOT NULL DEFAULT 0, snapshot JSONB,
 failurecode TEXT, startedat TIMESTAMPTZ, finishedat TIMESTAMPTZ, UNIQUE(huntid,sourceid), UNIQUE(id,userid),
 FOREIGN KEY(huntid,userid) REFERENCES hunt_runs(id,userid), FOREIGN KEY(sourceid,userid) REFERENCES company_sources(id,userid)
);
ALTER TABLE jobs ADD COLUMN companysourceid TEXT, ADD COLUMN providerregion TEXT NOT NULL DEFAULT 'global',
 ADD COLUMN applicationurl TEXT, ADD COLUMN providermetadata JSONB, ADD COLUMN firstseenat TIMESTAMPTZ, ADD COLUMN lastseenat TIMESTAMPTZ,
 ADD COLUMN availability TEXT NOT NULL DEFAULT 'unknown' CHECK(availability IN ('unknown','open','missing','closed')),
 ADD COLUMN absencecount INTEGER NOT NULL DEFAULT 0, ADD COLUMN firstabsentat TIMESTAMPTZ, ADD COLUMN lastabsentat TIMESTAMPTZ, ADD COLUMN lastabsencefetchid TEXT;
ALTER TABLE jobs ADD CONSTRAINT jobs_source_owner_fk FOREIGN KEY(companysourceid,userid) REFERENCES company_sources(id,userid);
CREATE UNIQUE INDEX jobs_company_source_identity ON jobs(companysourceid,providerjobid);
-- Necessary compatibility exception: the former key cannot represent Lever EU
-- and global boards with the same token/id. Default global preserves every old
-- uniqueness rule for existing providers/rows; URL uniqueness is untouched.
DROP INDEX jobs_owner_provider_key;
CREATE UNIQUE INDEX jobs_owner_provider_key ON jobs(userid,source,providerregion,boardtoken,providerjobid);
CREATE TABLE hunt_observations (
 fetchid TEXT NOT NULL, userid TEXT NOT NULL, providerjobid TEXT NOT NULL, jobid TEXT REFERENCES jobs(id),
 outcome TEXT NOT NULL CHECK(outcome IN ('inserted','updated','duplicate','url_collision','identity_collision')),
 createdat TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(fetchid,providerjobid), FOREIGN KEY(fetchid,userid) REFERENCES source_fetch_runs(id,userid)
);
CREATE INDEX sources_owner_enabled ON company_sources(userid,enabled) WHERE removedat IS NULL;
CREATE INDEX fetches_hunt_owner ON source_fetch_runs(huntid,userid);
COMMIT;
