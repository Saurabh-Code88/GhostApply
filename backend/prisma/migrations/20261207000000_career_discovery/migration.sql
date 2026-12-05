BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
ALTER TABLE company_sources DROP CONSTRAINT company_sources_provider_check;
ALTER TABLE company_sources ADD CONSTRAINT company_sources_provider_check CHECK(provider IN ('greenhouse','lever','ashby','smartrecruiters','custom'));
ALTER TABLE company_sources ADD COLUMN sourceurl TEXT, ADD COLUMN sourceevidence JSONB;
COMMIT;
