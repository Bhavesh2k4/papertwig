import type { ProcessResult } from "@papertwig/db/outbox";
import { log } from "@papertwig/platform/log";

// The parts of a queue message this file uses.
export type QueueMessage = {
  id: string;
  attempts: number;
  body: unknown;
  ack(): void;
  retry(): void;
};

// Acknowledges a message once processing returns a result, and retries it when processing
// throws. One failing message never holds up the rest of the batch.
export async function consume(
  messages: readonly QueueMessage[],
  process: (body: unknown) => Promise<ProcessResult>,
): Promise<void> {
  for (const msg of messages) {
    try {
      const result = await process(msg.body);
      log.info("outbox.consume", { messageId: msg.id, delivery: msg.attempts, result });
      msg.ack();
    } catch (err) {
      log.warn("outbox.consume", {
        messageId: msg.id,
        delivery: msg.attempts,
        result: "retry",
        error: err instanceof Error ? err.name : "unknown",
      });
      msg.retry();
    }
  }
}
