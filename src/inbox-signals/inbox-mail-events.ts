import type { AgentHarnessServices } from "../agent-task/agent-harness-services.js";
import { canonicalHash } from "../agent-task/canonical-hash.js";
import type { EnvironmentEventV1 } from "../agent-task/environment-event-types.js";
import type { JsonValue } from "../agent-task/json-types.js";
import type { AgentTaskV1 } from "../agent-task/task-types.js";
import type { InboxMessagePayloadV1, MailDirection } from "./inbox-signal-types.js";
import { mailSender, mailSubject } from "./mail-text.js";

const EVIDENCE_TTL_MS = 7 * 86_400_000;
/** Leftovers returned with one poll; the rest follow once these are classified. */
const MAX_LEFTOVERS = 50;

export interface InboxEventSummary {
  eventId: string; provider: string; sender: string; subject: string;
  direction: MailDirection; receivedAt: string;
  sourceMessageHash: string; securityFlags: string[];
  /** Delivered again after a sync started over; its signal stands. */
  alreadyClassified?: true;
}

/**
 * Mail events of a task and their encrypted 7-day copies.
 *
 * A mail that was never classified blocks task_wait/task_complete, and it cannot be
 * classified once its copy is gone. Such an event is dead-lettered so the loop can go on;
 * if the provider delivers the mail again it gets a replacement event with a fresh copy,
 * and the old event id resolves to the replacement.
 */
export class InboxMailEvents {
  public constructor(private readonly harness: AgentHarnessServices) {}

  public async ingest(
    task: AgentTaskV1, message: InboxMessagePayloadV1, dedupeKey: string,
  ): Promise<InboxEventSummary> {
    const store = this.#store();
    const payloadHash = canonicalHash(message as unknown as JsonValue);
    let key = dedupeKey;
    let event = await this.harness.events.findByDedupeKey(task.id, key);
    while (event && !await this.#payload(event) && !await this.#classified(event)) {
      await this.harness.events.deadLetter(event.id);
      key = replacementKey(event);
      event = await this.harness.events.findByDedupeKey(task.id, key);
    }
    if (!event) {
      const evidence = await store.save({
        taskId: task.id, runId: task.activeRunId!, kind: "connector_payload",
        payloadHash, payload: message as unknown as JsonValue,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + EVIDENCE_TTL_MS).toISOString(),
      });
      event = await this.harness.events.enqueue({
        taskId: task.id, source: "mail",
        type: message.direction === "sent" ? "mail.message_sent" : "mail.message_received",
        trust: "external_untrusted", occurredAt: message.receivedAt,
        dedupeKey: key, payloadRef: evidence.id, payloadHash,
      });
    }
    await this.harness.events.markDelivered(event.id);
    return summarize(event.id, message, payloadHash);
  }

  /** The event with a readable copy and its mail; the id may be one that was replaced. */
  public async read(
    taskId: string, eventId: string,
  ): Promise<{ eventId: string; message: InboxMessagePayloadV1 }> {
    let event = await this.harness.events.get(taskId, eventId);
    if (event.source !== "mail" || !event.payloadRef) throw new Error("Mail event payload 不可用");
    this.#store();
    for (;;) {
      const message = await this.#payload(event);
      if (message) return { eventId: event.id, message };
      const next = await this.harness.events.findByDedupeKey(taskId, replacementKey(event));
      if (!next) break;
      event = next;
    }
    if (await this.#classified(event)) {
      throw new Error("邮件原始 evidence 已过期；这封邮件此前已分类，以已记录的邮件信号为准");
    }
    await this.harness.events.deadLetter(event.id);
    throw new Error(
      `邮件原始 evidence 已过期或 hash 不匹配，无法再分类，这封邮件已不再待处理；` +
      `请告知用户自行到邮箱查看 ${event.occurredAt} 的这封邮件`,
    );
  }

  /**
   * Unclassified mail the agent can still classify, oldest first. Unclassified mail whose
   * copy is gone is released on the way. A checkpoint acknowledges events and the mailbox
   * cursor has moved past them, so this is how a resumed run learns their ids.
   */
  public async unclassified(taskId: string): Promise<InboxEventSummary[]> {
    if (!this.harness.evidence) return [];
    const classified = new Set((await this.harness.signals.list(taskId)).map((signal) => signal.eventId));
    const readable: InboxEventSummary[] = [];
    for (const event of await this.harness.events.all(taskId)) {
      if (event.source !== "mail" || event.status === "dead_letter" || classified.has(event.id)) continue;
      // Null: locked or busy right now, so neither offered nor given up.
      const message = await this.#payload(event).catch(() => null);
      if (message) readable.push(summarize(event.id, message, event.payloadHash));
      else if (message === undefined) await this.harness.events.deadLetter(event.id);
    }
    return readable.slice(0, MAX_LEFTOVERS);
  }

  #store() {
    if (!this.harness.evidence) throw new Error("加密 Connector evidence store 不可用");
    return this.harness.evidence;
  }

  /** Undefined means gone for good: the store throws for a copy it merely cannot read right now. */
  async #payload(event: EnvironmentEventV1): Promise<InboxMessagePayloadV1 | undefined> {
    const evidence = event.payloadRef ? await this.#store().read(event.payloadRef) : undefined;
    if (evidence?.kind !== "connector_payload" || evidence.payloadHash !== event.payloadHash) return undefined;
    return readPayload(evidence.payload);
  }

  async #classified(event: EnvironmentEventV1): Promise<boolean> {
    return (await this.harness.signals.list(event.taskId)).some((signal) => signal.eventId === event.id);
  }
}

function replacementKey(event: EnvironmentEventV1): string {
  return `${event.dedupeKey}:replaces:${event.id}`;
}

function summarize(
  eventId: string, message: InboxMessagePayloadV1, sourceMessageHash: string,
): InboxEventSummary {
  return {
    eventId, provider: message.provider, sender: message.sender,
    subject: message.subject, direction: message.direction,
    receivedAt: message.receivedAt, sourceMessageHash,
    securityFlags: message.securityFlags ?? [],
  };
}

function readPayload(value: JsonValue): InboxMessagePayloadV1 {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Connector payload 无效");
  }
  const payload = structuredClone(value) as unknown as InboxMessagePayloadV1;
  payload.direction ??= "received";
  payload.directionEvidence ??= null;
  // Copies saved before the adapters named blank headers still hold the blanks.
  payload.sender = mailSender(payload.sender);
  payload.subject = mailSubject(payload.subject);
  return payload;
}
