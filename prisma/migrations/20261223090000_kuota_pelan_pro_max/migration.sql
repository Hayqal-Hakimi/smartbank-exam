-- PlanTier: RM5 -> PRO, RM10 -> MAX
CREATE TYPE "PlanTier_new" AS ENUM ('PERCUMA', 'PRO', 'MAX');

ALTER TABLE "users" ALTER COLUMN "plan" DROP DEFAULT;

ALTER TABLE "users"
  ALTER COLUMN "plan" TYPE "PlanTier_new"
  USING (
    CASE "plan"::text
      WHEN 'RM5' THEN 'PRO'
      WHEN 'RM10' THEN 'MAX'
      ELSE "plan"::text
    END
  )::"PlanTier_new";

ALTER TABLE "users" ALTER COLUMN "plan" SET DEFAULT 'PERCUMA'::"PlanTier_new";

ALTER TABLE "usage_events"
  ALTER COLUMN "planAtTime" TYPE "PlanTier_new"
  USING (
    CASE "planAtTime"::text
      WHEN 'RM5' THEN 'PRO'
      WHEN 'RM10' THEN 'MAX'
      ELSE "planAtTime"::text
    END
  )::"PlanTier_new";

ALTER TABLE "payment_submissions"
  ALTER COLUMN "plan" TYPE "PlanTier_new"
  USING (
    CASE "plan"::text
      WHEN 'RM5' THEN 'PRO'
      WHEN 'RM10' THEN 'MAX'
      ELSE "plan"::text
    END
  )::"PlanTier_new";

DROP TYPE "PlanTier";
ALTER TYPE "PlanTier_new" RENAME TO "PlanTier";

-- UsageAction: kaunter PANTAS berasingan daripada SET
ALTER TYPE "UsageAction" ADD VALUE 'PANTAS_GENERATED' BEFORE 'SET_GENERATED';

-- Tarikh mula pelan untuk tetingkap reset tetap
ALTER TABLE "users" ADD COLUMN "planStartedAt" TIMESTAMP(3);

UPDATE "users"
SET "planStartedAt" = "planExpiresAt" - INTERVAL '30 days'
WHERE "plan" <> 'PERCUMA' AND "planExpiresAt" IS NOT NULL AND "planStartedAt" IS NULL;
