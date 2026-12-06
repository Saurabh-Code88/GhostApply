BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
CREATE TABLE application_tracker (
 id text PRIMARY KEY, userid text NOT NULL REFERENCES users(id), jobid text NOT NULL,
 status text NOT NULL DEFAULT 'discovered' CHECK(status IN ('discovered','shortlisted','preparing','ready','applied','interview','assessment','offer','rejected','withdrawn')),
 packageid text, resumeid text, resumehash text, notes text NOT NULL DEFAULT '', contacts jsonb NOT NULL DEFAULT '[]',
 appliedat timestamptz, interviewat timestamptz, followupat timestamptz, revision integer NOT NULL DEFAULT 1,
 createdat timestamptz NOT NULL DEFAULT now(), updatedat timestamptz NOT NULL DEFAULT now(),
 UNIQUE(userid,jobid), UNIQUE(id,userid), FOREIGN KEY(jobid,userid) REFERENCES jobs(id,userid),
 FOREIGN KEY(packageid,userid) REFERENCES application_packages(id,userid)
);
CREATE TABLE application_tracker_events (
 id text PRIMARY KEY, trackerid text NOT NULL, userid text NOT NULL, fromstatus text, tostatus text NOT NULL,
 kind text NOT NULL, details jsonb NOT NULL DEFAULT '{}', createdat timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(trackerid,userid) REFERENCES application_tracker(id,userid)
);
CREATE INDEX tracker_owner_updated ON application_tracker(userid,updatedat DESC);
CREATE INDEX tracker_reminders ON application_tracker(followupat,interviewat);
CREATE TABLE automation_settings (
 userid text PRIMARY KEY REFERENCES users(id), config jsonb NOT NULL, enabled boolean NOT NULL DEFAULT false,
 consentat timestamptz, nextat timestamptz, revision integer NOT NULL DEFAULT 1,
 triggerid text UNIQUE, triggerhash text, updatedat timestamptz NOT NULL DEFAULT now(),
 CHECK(NOT enabled OR consentat IS NOT NULL)
);
CREATE INDEX automation_next ON automation_settings(nextat) WHERE enabled;
CREATE TABLE workflow_runs (
 id text PRIMARY KEY, userid text NOT NULL REFERENCES users(id), triggerkey text NOT NULL, trigger text NOT NULL CHECK(trigger IN ('manual','schedule')),
 config jsonb NOT NULL, stage text NOT NULL DEFAULT 'hunt' CHECK(stage IN ('hunt','match','select','research','prepare','review')),
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','succeeded','partial','failed','cancelled')),
 huntid text, matchid text, researchid text, preparationid text, selected jsonb NOT NULL DEFAULT '[]', counters jsonb NOT NULL DEFAULT '{}',
 cancelrequested boolean NOT NULL DEFAULT false, leasetoken text, leaseuntil timestamptz,
 failurecode text, attempts integer NOT NULL DEFAULT 0, stageattempts integer NOT NULL DEFAULT 0,
 createdat timestamptz NOT NULL DEFAULT now(), updatedat timestamptz NOT NULL DEFAULT now(),
 deadlineat timestamptz NOT NULL DEFAULT now()+interval '30 minutes', finishedat timestamptz,
 UNIQUE(userid,triggerkey)
);
CREATE UNIQUE INDEX workflow_one_active ON workflow_runs((1)) WHERE status IN ('queued','running');
CREATE INDEX workflow_owner_recent ON workflow_runs(userid,createdat DESC);
CREATE TABLE agent_notifications (
 id text PRIMARY KEY, userid text NOT NULL REFERENCES users(id), eventkey text NOT NULL, kind text NOT NULL,
 title text NOT NULL, target text NOT NULL, entityid text, details jsonb NOT NULL DEFAULT '{}',
 readat timestamptz, createdat timestamptz NOT NULL DEFAULT now(), UNIQUE(userid,eventkey)
);
CREATE INDEX notifications_owner_recent ON agent_notifications(userid,createdat DESC);
COMMIT;
