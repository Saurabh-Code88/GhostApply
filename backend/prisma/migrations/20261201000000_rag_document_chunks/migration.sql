-- Additive preparation only; never run automatically at application startup.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
ALTER TABLE "jobs"
 ADD COLUMN "ragindexedhash" TEXT,
 ADD COLUMN "ragindexedversion" TEXT,
 ADD COLUMN "ragchunkcount" INTEGER,
 ADD COLUMN "ragindexedat" TIMESTAMP(3);
CREATE TABLE "job_document_chunks" (
 "id" TEXT NOT NULL,
 "jobid" TEXT NOT NULL,
 "chunkindex" INTEGER NOT NULL,
 "sectionlabel" TEXT,
 "content" TEXT NOT NULL,
 "contenthash" TEXT NOT NULL,
 "documenthash" TEXT NOT NULL,
 "embeddingmodel" TEXT NOT NULL,
 "processingversion" TEXT NOT NULL,
 "tokencount" INTEGER NOT NULL,
 "embedding" vector(384) NOT NULL,
 "createdat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "job_document_chunks_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "job_document_chunks_jobid_fkey" FOREIGN KEY ("jobid") REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "job_document_chunks_bounds" CHECK ("chunkindex" >= 0 AND "tokencount" BETWEEN 1 AND 256 AND length("content") > 0),
 CONSTRAINT "job_document_chunks_unit_vector" CHECK (abs(1 + (embedding <#> embedding)) < 0.001)
);
CREATE UNIQUE INDEX "job_document_chunks_jobid_chunkindex_key" ON "job_document_chunks"("jobid", "chunkindex");
CREATE UNIQUE INDEX "job_document_chunks_jobid_contenthash_key" ON "job_document_chunks"("jobid", "contenthash");
-- The leading jobid in both indexes supports parent/tenant-filtered exact cosine search.
-- No speculative HNSW index: benchmark scoped chunk counts/recall before introducing ANN.
COMMIT;
