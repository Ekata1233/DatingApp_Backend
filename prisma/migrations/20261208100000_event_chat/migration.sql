BEGIN;

-- CreateEnum
CREATE TYPE "EventChatRole" AS ENUM ('ORGANIZER', 'HOST', 'USER');

-- CreateEnum
CREATE TYPE "EventChatKind" AS ENUM ('GROUP', 'DIRECT');

-- CreateTable
CREATE TABLE "event_chat_conversations" (
    "id" UUID NOT NULL,
    "eventDateId" UUID NOT NULL,
    "kind" "EventChatKind" NOT NULL,
    "key" TEXT NOT NULL,
    "firstRole" "EventChatRole",
    "firstId" UUID,
    "secondRole" "EventChatRole",
    "secondId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "event_chat_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_chat_messages" (
    "id" SERIAL NOT NULL,
    "conversationId" UUID NOT NULL,
    "senderRole" "EventChatRole" NOT NULL,
    "senderId" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "text" VARCHAR(4000) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),
    "removedByRole" "EventChatRole",
    "removedById" UUID,

    CONSTRAINT "event_chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_chat_reads" (
    "conversationId" UUID NOT NULL,
    "actorRole" "EventChatRole" NOT NULL,
    "actorId" UUID NOT NULL,
    "lastMessageId" INTEGER NOT NULL,

    CONSTRAINT "event_chat_reads_pkey" PRIMARY KEY ("conversationId","actorRole","actorId")
);

-- CreateIndex
CREATE UNIQUE INDEX "event_chat_conversations_eventDateId_key_key" ON "event_chat_conversations"("eventDateId", "key");

-- CreateIndex
CREATE INDEX "event_chat_messages_conversationId_id_idx" ON "event_chat_messages"("conversationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "event_chat_messages_conversationId_senderRole_senderId_clie_key" ON "event_chat_messages"("conversationId", "senderRole", "senderId", "clientId");

-- AddForeignKey
ALTER TABLE "event_chat_conversations" ADD CONSTRAINT "event_chat_conversations_eventDateId_fkey" FOREIGN KEY ("eventDateId") REFERENCES "event_dates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_chat_messages" ADD CONSTRAINT "event_chat_messages_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "event_chat_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_chat_reads" ADD CONSTRAINT "event_chat_reads_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "event_chat_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
