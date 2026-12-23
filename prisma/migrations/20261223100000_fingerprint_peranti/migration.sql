-- Jejak peranti: fingerprint ringan sebagai fallback bila cookie sb_device_id dipadam.
ALTER TABLE "usage_events" ADD COLUMN "fingerprint" TEXT;
ALTER TABLE "user_devices" ADD COLUMN "fingerprint" TEXT;
CREATE INDEX "user_devices_fingerprint_idx" ON "user_devices"("fingerprint");
