-- `nota` lama dinamakan semula sebagai tempat transaksi (kekal nullable untuk rekod lama).
ALTER TABLE "payment_submissions" RENAME COLUMN "nota" TO "tempat";

-- Sebab keputusan admin (terutama penolakan).
ALTER TABLE "payment_submissions" ADD COLUMN "reviewNote" TEXT;
