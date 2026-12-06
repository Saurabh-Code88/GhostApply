BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
CREATE UNIQUE INDEX jobs_id_owner_match_key ON jobs(id,userid);
CREATE TABLE candidate_match_preferences (
 userid TEXT PRIMARY KEY REFERENCES users(id), preferences JSONB NOT NULL DEFAULT '{}',
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0), updatedat TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE match_runs (
 id TEXT PRIMARY KEY, userid TEXT NOT NULL REFERENCES users(id), contextversion TEXT NOT NULL,
 context JSONB NOT NULL, reason TEXT NOT NULL, algorithm TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','waiting_index','succeeded','partial','failed','cancelled')),
 leasetoken TEXT, leaseuntil TIMESTAMPTZ, attempts INTEGER NOT NULL DEFAULT 0,
 selected INTEGER NOT NULL DEFAULT 0, processed INTEGER NOT NULL DEFAULT 0,
 cancelrequested BOOLEAN NOT NULL DEFAULT false, failurecode TEXT, truncated BOOLEAN NOT NULL DEFAULT false,
 deadlineat TIMESTAMPTZ NOT NULL DEFAULT now()+interval '15 minutes',
 createdat TIMESTAMPTZ NOT NULL DEFAULT now(), finishedat TIMESTAMPTZ,
 UNIQUE(id,userid)
);
CREATE UNIQUE INDEX match_runs_owner_active ON match_runs(userid) WHERE status IN ('queued','running','waiting_index');
CREATE TABLE match_run_items (
 runid TEXT NOT NULL, userid TEXT NOT NULL, jobid TEXT NOT NULL, jobhash TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','waiting_index','done','failed')),
 failurecode TEXT, PRIMARY KEY(runid,jobid),
 FOREIGN KEY(runid,userid) REFERENCES match_runs(id,userid),
 FOREIGN KEY(jobid,userid) REFERENCES jobs(id,userid)
);
CREATE TABLE job_matches (
 id TEXT PRIMARY KEY, userid TEXT NOT NULL, jobid TEXT NOT NULL, contextversion TEXT NOT NULL,
 resumehash TEXT NOT NULL, jobhash TEXT NOT NULL, algorithm TEXT NOT NULL,
 score NUMERIC(5,2) CHECK(score>=0 AND score<=100), eligibility TEXT NOT NULL CHECK(eligibility IN ('compatible','needs_verification','confirmed_conflict')),
 explanation JSONB NOT NULL, semanticpending BOOLEAN NOT NULL DEFAULT true,
 reviewstatus TEXT NOT NULL DEFAULT 'new' CHECK(reviewstatus IN ('new','saved','dismissed','reviewed')),
 createdat TIMESTAMPTZ NOT NULL DEFAULT now(), updatedat TIMESTAMPTZ NOT NULL DEFAULT now(),
 FOREIGN KEY(jobid,userid) REFERENCES jobs(id,userid),
 UNIQUE(userid,jobid,contextversion,jobhash,algorithm)
);
CREATE INDEX job_matches_owner_rank ON job_matches(userid,contextversion,eligibility,score DESC);
CREATE TABLE match_resume_vectors (
 userid TEXT NOT NULL REFERENCES users(id), resumehash TEXT NOT NULL, model TEXT NOT NULL,
 processingversion TEXT NOT NULL, embedding vector(384) NOT NULL,
 createdat TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(userid,resumehash,model,processingversion)
);
CREATE TABLE match_hunt_receipts (
 huntid TEXT PRIMARY KEY, userid TEXT NOT NULL, enqueuedat TIMESTAMPTZ NOT NULL DEFAULT now(),
 FOREIGN KEY(huntid,userid) REFERENCES hunt_runs(id,userid)
);
COMMIT;
