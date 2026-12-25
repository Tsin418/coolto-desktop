import type { ReplyKind } from "../../../../reply/reply-types.js";

export interface ReplyRequest {
  applicationId: string;
  interviewId?: string | undefined;
  kind?: ReplyKind | undefined;
  /** A time the employer offered and nothing is saved of yet; without `start`, none of them fits. */
  proposed?: { start?: number; minutes: number; type: "video" | "assessment" | "other" } | undefined;
  /** The message that has just been saved and is answered now. */
  notice?: string | undefined;
}

const openers = new Set<(request: ReplyRequest) => void>();

/** Opens the reply to an employer from anywhere in the window. */
export function openReply(request: ReplyRequest): void {
  openers.forEach((listener) => listener(request));
}

/** The host next to the pages shows the dialog; it is the only subscriber. */
export function onOpenReply(listener: (request: ReplyRequest) => void): () => void {
  openers.add(listener);
  return () => { openers.delete(listener); };
}
