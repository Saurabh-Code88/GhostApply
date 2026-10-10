-- Enable pgvector (embeddings are managed at runtime in initDB)
CREATE EXTENSION IF NOT EXISTS vector;

-- CreateEnum
CREATE TYPE "jobstatus" AS ENUM ('PENDING', 'MATCHED', 'SKIPPED', 'SELECTED', 'SENT', 'REPLIED', 'GHOSTED');

-- CreateEnum
CREATE TYPE "outreachstatus" AS ENUM ('DRAFT', 'SENT', 'REPLIED', 'GHOSTED');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "name" TEXT,
    "status" TEXT,
    "location" TEXT,
    "targetjobs" TEXT,
    "securityquestion" TEXT,
    "securityanswer" TEXT,
    "isonboarded" BOOLEAN NOT NULL DEFAULT false,
    "createdat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedat" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resumes" (
    "id" TEXT NOT NULL,
    "userid" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "targetroles" TEXT,
    "targetskills" TEXT,
    "searchkeywords" TEXT,
    "experiencelevel" TEXT,
    "createdat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedat" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "resumes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jobs" (
    "id" TEXT NOT NULL,
    "userid" TEXT,
    "title" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "location" TEXT,
    "salary" TEXT,
    "description" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "postedat" TIMESTAMP(3),
    "fitscore" DOUBLE PRECISION,
    "fitreason" TEXT,
    "status" "jobstatus" NOT NULL DEFAULT 'PENDING',
    "foundername" TEXT,
    "founderlinkedin" TEXT,
    "foundertwitter" TEXT,
    "founderemail" TEXT,
    "companynews" TEXT,
    "draftmessage" TEXT,
    "outreachchannel" TEXT,
    "sentat" TIMESTAMP(3),
    "createdat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedat" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outreach_logs" (
    "id" TEXT NOT NULL,
    "jobid" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'linkedin',
    "threadid" TEXT,
    "sentat" TIMESTAMP(3),
    "status" "outreachstatus" NOT NULL DEFAULT 'DRAFT',
    "createdat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outreach_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "schedules" (
    "id" TEXT NOT NULL,
    "userid" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'Daily Hunt',
    "cronexpr" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "lastrunat" TIMESTAMP(3),
    "nextrunat" TIMESTAMP(3),
    "createdat" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedat" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "schedules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "resumes_userid_key" ON "resumes"("userid");

-- CreateIndex
CREATE UNIQUE INDEX "jobs_url_key" ON "jobs"("url");

-- AddForeignKey
ALTER TABLE "resumes" ADD CONSTRAINT "resumes_userid_fkey" FOREIGN KEY ("userid") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_userid_fkey" FOREIGN KEY ("userid") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outreach_logs" ADD CONSTRAINT "outreach_logs_jobid_fkey" FOREIGN KEY ("jobid") REFERENCES "jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_userid_fkey" FOREIGN KEY ("userid") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
