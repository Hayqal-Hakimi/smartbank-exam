-- Pembaikan audit 27 Dis: buang indeks/kolum mati, tambah cooldown peranti & indeks kuota.
DROP INDEX IF EXISTS "questions_tahun_negeri_idx";
ALTER TABLE "generated_sets" DROP COLUMN IF EXISTS "tapisTahun", DROP COLUMN IF EXISTS "tapisNegeri";
ALTER TABLE "user_devices" ADD COLUMN "revokedAt" TIMESTAMP(3);
CREATE INDEX "usage_events_fingerprint_createdAt_idx" ON "usage_events"("fingerprint", "createdAt");
CREATE INDEX "usage_events_ipAddress_createdAt_idx" ON "usage_events"("ipAddress", "createdAt");
