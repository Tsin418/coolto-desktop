import {
  APPLY_WAYS, isApplyWay, type ApplyDraft, type ApplyMessage, type ApplyReferral, type ApplyResumeChoice, type ApplySource,
} from "./apply-types.js";

export const MAX_SUBJECT = 300;
export const MAX_BODY = 10_000;

/** Reads what was stored or exported, or what the page sends; null when it is not such a record. */
export function savedApplyDraft(value: unknown): ApplyDraft | null {
  const record = plain(value);
  if (!record || typeof record.jdId !== "string" || !record.jdId || record.jdId.length > 100) return null;
  const saved = plain(record.messages) ?? {};
  const messages: ApplyDraft["messages"] = {};
  for (const way of APPLY_WAYS) {
    const message = savedMessage(saved[way]);
    if (message) messages[way] = message;
  }
  return {
    jdId: record.jdId, way: isApplyWay(record.way) ? record.way : null, resume: savedChoice(record.resume), messages,
    ...(savedReferral(record.referral) ? { referral: savedReferral(record.referral)! } : {}),
    updatedAt: time(record.updatedAt),
  };
}

export function savedMessage(value: unknown): ApplyMessage | null {
  const record = plain(value) as { subject: string | null; body: string | null; [key: string]: unknown } | undefined;
  if (!record || !text(record.subject, MAX_SUBJECT) || !text(record.body, MAX_BODY)) return null;
  const list = (items: unknown) => Array.isArray(items) ? items.slice(0, 50) : [];
  return {
    subject: record.subject?.replace(/\s+/gu, " ") ?? null, body: record.body, by: record.by === "model" ? "model" : "user",
    sources: list(record.sources).flatMap((item): ApplySource[] => {
      const source = plain(item);
      return typeof source?.id === "string" && typeof source.title === "string" && source.title.length <= 500
        ? [{ id: source.id.slice(0, 100), title: source.title }] : [];
    }),
    doubts: list(record.doubts).filter((item): item is string => typeof item === "string" && item.length <= 100),
    updatedAt: time(record.updatedAt),
  };
}

export function savedReferral(value: unknown): ApplyReferral | null {
  const record = plain(value);
  return record && typeof record.contact === "string" && typeof record.code === "string" &&
    record.contact.length <= 240 && record.code.length <= 240 ? { contact: record.contact, code: record.code } : null;
}

export function savedChoice(value: unknown): ApplyResumeChoice | null {
  const record = plain(value);
  return record && (record.kind === "library" || record.kind === "file") && typeof record.id === "string" &&
    record.id && record.id.length <= 100 ? { kind: record.kind, id: record.id } : null;
}

function text(value: unknown, maximum: number): boolean {
  return value === null || (typeof value === "string" && value.length <= maximum);
}

function time(value: unknown): string {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : new Date().toISOString();
}

function plain(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}
