BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
CREATE UNIQUE INDEX job_matches_id_owner_preparation_key ON job_matches(id,userid);
CREATE TABLE company_research (
 id TEXT PRIMARY KEY, userid TEXT NOT NULL REFERENCES users(id), companykey TEXT NOT NULL,
 company TEXT NOT NULL, website TEXT, facts JSONB NOT NULL, fingerprint TEXT NOT NULL,
 researchedat TIMESTAMPTZ NOT NULL DEFAULT now(), expiresat TIMESTAMPTZ NOT NULL,
 UNIQUE(userid,companykey), UNIQUE(id,userid)
);
CREATE TABLE job_research (
 id TEXT PRIMARY KEY, userid TEXT NOT NULL, jobid TEXT NOT NULL, jobhash TEXT NOT NULL,
 companyresearchid TEXT NOT NULL, evidence JSONB NOT NULL, fingerprint TEXT NOT NULL,
 createdat TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(userid,jobid,fingerprint), UNIQUE(id,userid),
 FOREIGN KEY(jobid,userid) REFERENCES jobs(id,userid),
 FOREIGN KEY(companyresearchid,userid) REFERENCES company_research(id,userid)
);
CREATE TABLE preparation_runs (
 id TEXT PRIMARY KEY, userid TEXT NOT NULL REFERENCES users(id), requestkey TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('research','prepare')), options JSONB NOT NULL,
 status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','succeeded','partial','failed','cancelled')),
 leasetoken TEXT, leaseuntil TIMESTAMPTZ, attempts INTEGER NOT NULL DEFAULT 0,
 cancelrequested BOOLEAN NOT NULL DEFAULT false, selected INTEGER NOT NULL, processed INTEGER NOT NULL DEFAULT 0,
 deadlineat TIMESTAMPTZ NOT NULL DEFAULT now()+interval '6 minutes', failurecode TEXT,
 createdat TIMESTAMPTZ NOT NULL DEFAULT now(), finishedat TIMESTAMPTZ,
 UNIQUE(userid,requestkey), UNIQUE(id,userid)
);
CREATE UNIQUE INDEX preparation_owner_active ON preparation_runs(userid) WHERE status IN ('queued','running');
CREATE TABLE preparation_items (
 runid TEXT NOT NULL, userid TEXT NOT NULL, jobid TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','done','failed','cancelled')),
 researchid TEXT, packageid TEXT, failurecode TEXT, attempts INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(runid,jobid), FOREIGN KEY(runid,userid) REFERENCES preparation_runs(id,userid),
 FOREIGN KEY(jobid,userid) REFERENCES jobs(id,userid)
);
CREATE TABLE application_packages (
 id TEXT PRIMARY KEY, userid TEXT NOT NULL, jobid TEXT NOT NULL, inputhash TEXT NOT NULL,
 contextversion TEXT NOT NULL, jobhash TEXT NOT NULL, researchid TEXT NOT NULL,
 matchid TEXT NOT NULL, eligibility TEXT NOT NULL CHECK(eligibility IN ('compatible','needs_verification','confirmed_conflict')),
 generated JSONB NOT NULL, drafts JSONB NOT NULL, evidence JSONB NOT NULL,
 generation JSONB NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
 edited BOOLEAN NOT NULL DEFAULT false, reviewstatus TEXT NOT NULL DEFAULT 'draft' CHECK(reviewstatus IN ('draft','reviewed','ready','archived')),
 createdat TIMESTAMPTZ NOT NULL DEFAULT now(), updatedat TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(userid,jobid,inputhash), UNIQUE(id,userid),
 FOREIGN KEY(jobid,userid) REFERENCES jobs(id,userid), FOREIGN KEY(researchid,userid) REFERENCES job_research(id,userid),
 FOREIGN KEY(matchid,userid) REFERENCES job_matches(id,userid)
);
CREATE TABLE application_package_edits (
 packageid TEXT NOT NULL, userid TEXT NOT NULL, revision INTEGER NOT NULL,
 drafts JSONB NOT NULL, reviewstatus TEXT NOT NULL, createdat TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(packageid,revision), FOREIGN KEY(packageid,userid) REFERENCES application_packages(id,userid)
);
ALTER TABLE preparation_items ADD FOREIGN KEY(researchid,userid) REFERENCES job_research(id,userid),
 ADD FOREIGN KEY(packageid,userid) REFERENCES application_packages(id,userid);
COMMIT;
