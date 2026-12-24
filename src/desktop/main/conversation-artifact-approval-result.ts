import type { ApprovalResultArtifact, ChatMessage, DesktopAgentEvent } from "../shared/types.js";
import { sanitizeRendererText } from "./ipc-error-sanitizer.js";

/** Their result has a place of its own in the chat: a card, or the run that follows at once. */
const SHOWN_ELSEWHERE = new Set([
  "jd.save", "experience.import", "resume.strategy.choose", "agent_task.provision",
]);

/** Keeps what became of each card the user accepted, so the chat can say so and still knows later. */
export class ApprovalResultRecorder {
  readonly #cards = new Map<string, { title: string; actionType: string }>();

  public constructor(
    private readonly save: (conversationId: string, result: ApprovalResultArtifact) => Promise<void>,
    private readonly noteAccepted: (conversationId: string) => Promise<void>,
  ) {}

  /** The write is over by now, so a result that cannot be saved only costs its line after a relaunch. */
  public async record(conversationId: string, event: DesktopAgentEvent): Promise<ApprovalResultArtifact | undefined> {
    if (event.type === "approval.required") {
      const { id, title, actionType } = event.request;
      this.#cards.set(id, { title, actionType });
      return undefined;
    }
    if (event.type === "approval.resolved") {
      // Before the write: a crash in the middle must not read as "nothing was done".
      if (event.decision === "accept") await this.noteAccepted(conversationId).catch(() => undefined);
      else this.#cards.delete(event.requestId);
    }
    if (event.type !== "approval.completed" && event.type !== "approval.failed") return undefined;
    const card = this.#cards.get(event.requestId);
    this.#cards.delete(event.requestId);
    const failed = event.type === "approval.failed";
    if (!card || !failed && SHOWN_ELSEWHERE.has(card.actionType) && !needsWords(event)) return undefined;
    const result: ApprovalResultArtifact = {
      requestId: event.requestId,
      title: card.title,
      outcome: failed ? "failed" : "done",
      text: failed ? sanitizeRendererText(event.message) : event.summary,
      createdAt: new Date().toISOString(),
      ...replyTo(event),
    };
    await this.save(conversationId, result).catch(() => undefined);
    return result;
  }
}

/** A saved notice that may wait for an answer. */
function replyTo(event: DesktopAgentEvent): Pick<ApprovalResultArtifact, "reply"> {
  const details = event.type === "approval.completed" ? event.details : undefined;
  const reply: unknown = typeof details === "object" && details !== null ? Reflect.get(details, "reply") : undefined;
  if (typeof reply !== "object" || reply === null) return {};
  const applicationId: unknown = Reflect.get(reply, "applicationId");
  const notice: unknown = Reflect.get(reply, "notice");
  return typeof applicationId === "string" && typeof notice === "string"
    ? { reply: { applicationId, notice: notice.slice(0, 20_000) } } : {};
}

/** Work that goes on in another chat, and jobs of which some could not be saved. */
function needsWords(event: DesktopAgentEvent): boolean {
  const details = event.type === "approval.completed" ? event.details : undefined;
  if (typeof details !== "object" || details === null) return false;
  const notSaved: unknown = Reflect.get(details, "notSaved");
  return Reflect.get(details, "ownChat") === true || Array.isArray(notSaved) && notSaved.length > 0;
}

/** The last message there was when the user decided: a reply that came later is about the result. */
export function approvalResultAnchorId(messages: ChatMessage[], createdAt: string): string | undefined {
  const decided = Date.parse(createdAt);
  return messages.findLast((message) => Date.parse(message.createdAt) <= decided)?.id;
}
