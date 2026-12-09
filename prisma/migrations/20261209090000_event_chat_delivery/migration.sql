ALTER TABLE "event_chat_reads"
  ALTER COLUMN "lastMessageId" DROP NOT NULL,
  ADD COLUMN "lastDeliveredMessageId" INTEGER;
