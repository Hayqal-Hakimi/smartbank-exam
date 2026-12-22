-- CreateEnum
CREATE TYPE "PlanTier" AS ENUM ('PERCUMA', 'RM5', 'RM10');

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('USER', 'ADMIN');

-- CreateEnum
CREATE TYPE "QuestionKind" AS ENUM ('objektif', 'subjektif');

-- CreateEnum
CREATE TYPE "AnswerStatus" AS ENUM ('ada_skema', 'cadangan_sahaja', 'tiada');

-- CreateEnum
CREATE TYPE "MissingReason" AS ENUM ('kertas', 'carian');

-- CreateEnum
CREATE TYPE "SetMode" AS ENUM ('PANTAS', 'SET');

-- CreateEnum
CREATE TYPE "SetKind" AS ENUM ('subjektif', 'campur', 'objektif');

-- CreateEnum
CREATE TYPE "UsageAction" AS ENUM ('SET_GENERATED', 'PDF_GENERATED');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "name" TEXT,
    "email" TEXT,
    "emailVerified" TIMESTAMP(3),
    "image" TEXT,
    "plan" "PlanTier" NOT NULL DEFAULT 'PERCUMA',
    "planExpiresAt" TIMESTAMP(3),
    "role" "UserRole" NOT NULL DEFAULT 'USER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounts" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerAccountId" TEXT NOT NULL,
    "refresh_token" TEXT,
    "access_token" TEXT,
    "expires_at" INTEGER,
    "token_type" TEXT,
    "scope" TEXT,
    "id_token" TEXT,
    "session_state" TEXT,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" TEXT NOT NULL,
    "sessionToken" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification_tokens" (
    "identifier" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "questions" (
    "id" TEXT NOT NULL,
    "kertas" TEXT NOT NULL,
    "paparanKertas" TEXT NOT NULL,
    "sumber" TEXT NOT NULL,
    "tahun" INTEGER,
    "negeri" TEXT,
    "nomborSoalan" INTEGER,
    "jenis" "QuestionKind" NOT NULL,
    "babUtama" TEXT NOT NULL,
    "babSampingan" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "markah" INTEGER NOT NULL DEFAULT 1,
    "jawapanStatus" "AnswerStatus" NOT NULL,
    "jawapanHuruf" TEXT,
    "puncaTiada" "MissingReason",
    "imejKey" TEXT NOT NULL,
    "skemaKey" TEXT,
    "atribusi" TEXT,
    "kongsi" DECIMAL(5,4),
    "bercampur" BOOLEAN NOT NULL DEFAULT false,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "generated_sets" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mode" "SetMode" NOT NULL,
    "jenis" "SetKind" NOT NULL,
    "babKod" TEXT[],
    "hanyaSkema" BOOLEAN NOT NULL DEFAULT false,
    "tapisTahun" INTEGER,
    "tapisNegeri" TEXT,
    "sasaranMarkah" INTEGER,
    "jumlahMarkah" INTEGER NOT NULL,
    "notaTambahan" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "generated_sets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "generated_set_items" (
    "id" TEXT NOT NULL,
    "setId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "turutan" INTEGER NOT NULL,

    CONSTRAINT "generated_set_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saved_sets" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "generatedSetId" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "jumlahMarkah" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saved_sets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usage_events" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "action" "UsageAction" NOT NULL,
    "refId" TEXT,
    "planAtTime" "PlanTier" NOT NULL,
    "ipAddress" TEXT,
    "deviceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usage_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_devices" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "deviceToken" TEXT NOT NULL,
    "userAgent" TEXT,
    "lastIp" TEXT,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_submissions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "plan" "PlanTier" NOT NULL,
    "amountSen" INTEGER NOT NULL,
    "transactionRef" TEXT NOT NULL,
    "nota" TEXT,
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "keyword_candidates" (
    "id" TEXT NOT NULL,
    "term" TEXT NOT NULL,
    "hitCount" INTEGER NOT NULL DEFAULT 1,
    "lastUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "keyword_candidates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "accounts_provider_providerAccountId_key" ON "accounts"("provider", "providerAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_sessionToken_key" ON "sessions"("sessionToken");

-- CreateIndex
CREATE UNIQUE INDEX "verification_tokens_token_key" ON "verification_tokens"("token");

-- CreateIndex
CREATE UNIQUE INDEX "verification_tokens_identifier_token_key" ON "verification_tokens"("identifier", "token");

-- CreateIndex
CREATE INDEX "questions_babUtama_jenis_jawapanStatus_idx" ON "questions"("babUtama", "jenis", "jawapanStatus");

-- CreateIndex
CREATE INDEX "questions_tahun_negeri_idx" ON "questions"("tahun", "negeri");

-- CreateIndex
CREATE INDEX "questions_aktif_idx" ON "questions"("aktif");

-- CreateIndex
CREATE INDEX "generated_sets_userId_createdAt_idx" ON "generated_sets"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "generated_set_items_questionId_idx" ON "generated_set_items"("questionId");

-- CreateIndex
CREATE UNIQUE INDEX "generated_set_items_setId_turutan_key" ON "generated_set_items"("setId", "turutan");

-- CreateIndex
CREATE INDEX "saved_sets_userId_createdAt_idx" ON "saved_sets"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "usage_events_userId_action_createdAt_idx" ON "usage_events"("userId", "action", "createdAt");

-- CreateIndex
CREATE INDEX "user_devices_userId_lastSeenAt_idx" ON "user_devices"("userId", "lastSeenAt");

-- CreateIndex
CREATE UNIQUE INDEX "user_devices_userId_deviceToken_key" ON "user_devices"("userId", "deviceToken");

-- CreateIndex
CREATE UNIQUE INDEX "payment_submissions_transactionRef_key" ON "payment_submissions"("transactionRef");

-- CreateIndex
CREATE INDEX "payment_submissions_status_createdAt_idx" ON "payment_submissions"("status", "createdAt");

-- CreateIndex
CREATE INDEX "payment_submissions_userId_createdAt_idx" ON "payment_submissions"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "keyword_candidates_term_key" ON "keyword_candidates"("term");

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "generated_sets" ADD CONSTRAINT "generated_sets_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "generated_set_items" ADD CONSTRAINT "generated_set_items_setId_fkey" FOREIGN KEY ("setId") REFERENCES "generated_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "generated_set_items" ADD CONSTRAINT "generated_set_items_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_sets" ADD CONSTRAINT "saved_sets_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_sets" ADD CONSTRAINT "saved_sets_generatedSetId_fkey" FOREIGN KEY ("generatedSetId") REFERENCES "generated_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usage_events" ADD CONSTRAINT "usage_events_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_devices" ADD CONSTRAINT "user_devices_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_submissions" ADD CONSTRAINT "payment_submissions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
