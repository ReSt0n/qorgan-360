ALTER TABLE "Transfer" ADD COLUMN "assessmentRevision" INTEGER NOT NULL DEFAULT 1;
UPDATE "Transfer" t SET "assessmentRevision" = GREATEST(1, (SELECT COUNT(*) FROM "RiskAssessment" a WHERE a."transferId" = t.id));
