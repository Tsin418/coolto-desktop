import { inferArtifactAnchor } from "../shared/artifact-anchor.js";
import type { ChatMessage } from "../shared/types.js";

/**
 * The message a conversation card renders under: the reply that followed it in
 * the same turn, else the last message of that turn (the user's request when a
 * run ended without a reply). Cards never move into a neighbouring turn. The
 * anchor is derived on every read, because a run may still replace its messages.
 */
export function artifactAnchorId(
  messages: ChatMessage[],
  addedAt: string,
): string | undefined {
  const added = Date.parse(addedAt);
  if (!Number.isFinite(added)) return inferArtifactAnchor(messages, addedAt);
  const nextRequest = messages.findIndex((message) =>
    message.role === "user" && Date.parse(message.createdAt) > added);
  const before = nextRequest < 0 ? messages : messages.slice(0, nextRequest);
  const request = before.findLastIndex((message) => message.role === "user");
  const turn = before.slice(Math.max(request, 0));
  if (turn.length === 0) return inferArtifactAnchor(messages, addedAt);
  return inferArtifactAnchor(turn, addedAt) ?? turn.at(-1)?.id;
}

/**
 * An anchor saved by an earlier version. It is only usable while its message is
 * still visible and not older than the artifact: mid-run snapshots used to save
 * the reply before the one that produced the card.
 */
export function savedAnchorId(
  messages: ChatMessage[],
  artifact: { anchorMessageId?: string; createdAt: string },
): string | undefined {
  if (!artifact.anchorMessageId) return undefined;
  const id = currentMessageId(artifact.anchorMessageId);
  const message = messages.find((candidate) => candidate.id === id);
  return message && Date.parse(message.createdAt) >= Date.parse(artifact.createdAt)
    ? message.id : undefined;
}

/** Message ids used to end in the transcript index, which moves on compaction. */
function currentMessageId(id: string): string {
  return id.replace(/^((?:user|assistant)-\d+)-\d+$/u, "$1");
}
