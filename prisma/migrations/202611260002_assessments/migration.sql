CREATE TABLE "RiskAssessment" (
  "id" TEXT NOT NULL,
  "transferId" TEXT NOT NULL REFERENCES "Transfer"("id"),
  "score" INTEGER NOT NULL CHECK (score BETWEEN 0 AND 100),
  "signals" JSONB NOT NULL,
  "features" JSONB NOT NULL,
  "ruleVersion" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RiskAssessment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "RiskAssessment_transferId_createdAt_idx" ON "RiskAssessment"("transferId", "createdAt");
