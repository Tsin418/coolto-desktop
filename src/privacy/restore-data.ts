import { withoutForbiddenExportFields } from "./export-package.js";

const MAX_DEPTH = 80;
const MAX_VALUES = 5_000_000;
const UNSAFE_KEYS = new Set(["__proto__", "prototype", "constructor"]);

export type PlainRecord = Record<string, unknown>;

/**
 * Content read from an export file, made safe to work with: plain JSON of a bounded depth and
 * size, no key that could reach an object's prototype, and none of the fields an export must not
 * hold (owner ids, credentials, absolute paths, browser state).
 */
export function importedData(value: unknown): unknown {
  assertPlainData(value);
  return withoutForbiddenExportFields(value);
}

function assertPlainData(root: unknown): void {
  const queue: Array<{ value: unknown; depth: number }> = [{ value: root, depth: 0 }];
  let seen = 0;
  for (let next = queue.pop(); next; next = queue.pop()) {
    if ((seen += 1) > MAX_VALUES || next.depth > MAX_DEPTH) throw new Error("导出内容的结构超出限制");
    if (!next.value || typeof next.value !== "object") continue;
    for (const key of Object.keys(next.value)) {
      if (!Array.isArray(next.value) && UNSAFE_KEYS.has(key)) throw new Error("导出内容包含不允许的字段");
      const item = (next.value as PlainRecord)[key];
      if (item && typeof item === "object") queue.push({ value: item, depth: next.depth + 1 });
      else seen += 1;
    }
  }
}

export function isPlainRecord(value: unknown): value is PlainRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function plainRecord(value: unknown, label: string): PlainRecord {
  if (!isPlainRecord(value)) throw new Error(`${label} 无效`);
  return value;
}

export function plainList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function boundedText(value: unknown, label: string, maximum: number, required = true): string {
  if (typeof value !== "string" || value.length > maximum || (required && !value.trim())) {
    throw new Error(`${label} 无效`);
  }
  return value;
}

/** Business ids are opaque and never used as a path. */
export function recordId(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/u.test(value)) throw new Error("记录 ID 无效");
  return value;
}

/** Conversation and draft ids name their files, so only the app's own form is accepted. */
export function fileRecordId(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu.test(value)) {
    throw new Error("记录 ID 无效");
  }
  return value;
}

export function timestampText(value: unknown): string {
  if (typeof value !== "string" || value.length > 40 || !Number.isFinite(Date.parse(value))) throw new Error("时间无效");
  return value;
}

/** Links are opened in a browser; anything but a web address is dropped. */
export function webLink(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 4_000) return null;
  try {
    return ["https:", "http:"].includes(new URL(value).protocol) ? value : null;
  } catch {
    return null;
  }
}
