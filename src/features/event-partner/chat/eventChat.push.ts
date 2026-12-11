export async function sendEventChatPush(tokens: string[], eventDateId: string, conversationId: string) {
  if (!tokens.length) return;
  const { firebaseMessaging } = await import("../../../config/firebase");
  for (let offset = 0; offset < tokens.length; offset += 500) {
    const result = await firebaseMessaging.sendEachForMulticast({
      tokens: tokens.slice(offset, offset + 500),
      notification: { title: "Welvors event chat", body: "You have a new event message." },
      data: { type: "EVENT_CHAT_MESSAGE", eventDateId, conversationId },
    });
    if (result.failureCount) console.warn("[EVENT CHAT PUSH] Failed deliveries:", result.failureCount);
  }
}
