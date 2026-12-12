-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "entityId" TEXT,
ADD COLUMN     "entityType" TEXT,
ADD COLUMN     "messageId" TEXT,
ADD COLUMN     "metadata" JSONB,
ADD COLUMN     "type" TEXT;

-- CreateIndex
CREATE INDEX "Notification_userId_entityType_entityId_idx" ON "Notification"("userId", "entityType", "entityId");
