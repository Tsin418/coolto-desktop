import { createHash } from "node:crypto";

import type { JdRecord, JdRequirement, JdRequirementV2Importance } from "../../../api/types.js";
import type { JdFormInput } from "../../../jd/library-types.js";
import { dutyLines, MAX_JD_REQUIREMENT_LINES } from "../../../jd/requirement-lines.js";
import { normalizeJdSourceUrl } from "../../../jd/source.js";
import { createUuidV7 } from "../../../sync/uuid-v7.js";
import type { AssignedRequirement } from "./jd-sync-mapping.js";

export const MAX_JD_TEXT_LENGTH = 50_000;
const MAX_NAME_LENGTH = 300;
/** What the Agent may save, so every saved line can be edited. */
const MAX_REQUIREMENT_LENGTH = 2000;

/** The form's view of a saved job. */
export function jdFormInput(jd: JdRecord): JdFormInput {
  return {
    title: jd.title, rawText: jd.rawText, company: jd.company,
    location: jd.location ?? null, sourceUrl: jd.sourceUrl,
    required: jd.requirements.filter(isRequired).map((item) => oneLine(item.text)),
    preferred: jd.requirements.filter((item) => !isRequired(item)).map((item) => oneLine(item.text)),
  };
}

/** Trims and checks what the form sent; the messages name the field in the words of the form. */
export function normalizeJdForm(input: JdFormInput): JdFormInput {
  const title = input.title.trim();
  const rawText = input.rawText.replace(/\r\n?/gu, "\n").trim();
  if (!title) throw new Error("请填写岗位名称");
  if (!rawText) throw new Error("请粘贴岗位描述");
  if (rawText.length > MAX_JD_TEXT_LENGTH) throw new Error("岗位描述不能超过 50000 个字符");
  const [company, location] = [optional(input.company), optional(input.location)];
  if ([title, company, location].some((value) => (value?.length ?? 0) > MAX_NAME_LENGTH)) {
    throw new Error("岗位名称、公司和地点都不能超过 300 个字符");
  }
  const required = lines(input.required);
  const preferred = lines(input.preferred).filter((line) => !required.includes(line));
  if (required.length + preferred.length > MAX_JD_REQUIREMENT_LINES) {
    throw new Error("岗位要求最多 50 条");
  }
  return { title, rawText, company, location, sourceUrl: sourceUrl(input.sourceUrl), required, preferred };
}

/**
 * A line that was kept keeps its ID, category and keywords, so reports and resumes that cite it
 * stay valid; only a new or reworded line gets a new ID. Untouched lines also keep their order.
 */
export function mergeJdRequirements(
  current: readonly JdRequirement[],
  input: Pick<JdFormInput, "required" | "preferred"> & { rawText?: string },
): AssignedRequirement[] {
  const kept = new Map(current.map((item) => [oneLine(item.text), item]));
  const duties = dutyLines(input.rawText ?? "");
  const take = (text: string, required: boolean): AssignedRequirement => {
    const previous = kept.get(text);
    kept.delete(text);
    return {
      id: previous?.id ?? createUuidV7(), text: previous?.text ?? text,
      category: previous?.category ?? (duties.has(text) ? "responsibility" : "other"),
      importance: importance(previous, required),
      keywords: previous?.keywords ?? [], weight: previous?.weight ?? null, sortOrder: 0,
    };
  };
  const merged = [
    ...input.required.map((text) => take(text, true)),
    ...input.preferred.map((text) => take(text, false)),
  ];
  const order = new Map(current.map((item, index) => [item.id, index]));
  const untouched = merged.length === current.length && merged.every((item) =>
    order.has(item.id) && current[order.get(item.id)!]!.v2Importance === item.importance);
  if (untouched) merged.sort((left, right) => order.get(left.id)! - order.get(right.id)!);
  return merged.map((item, sortOrder) => ({ ...item, sortOrder }));
}

/** The stored job after an edit, in the shape `buildLocalJd` writes. */
export function changedJdPayload(
  payload: Record<string, unknown>,
  input: JdFormInput,
  requirements: readonly AssignedRequirement[],
  now: string,
): Record<string, unknown> {
  return {
    ...payload,
    title: input.title, company: input.company, location: input.location,
    sourceUrl: input.sourceUrl, rawText: input.rawText,
    jdHash: createHash("sha256").update(input.rawText).digest("hex"),
    requirements: requirements.map((item) => ({ ...item })), updatedAt: now,
  };
}

/** The keys of a stored job that the write contract of `toJdWritePayload` knows. */
export function jdWritePayload(local: Record<string, unknown>): Record<string, unknown> {
  const keys = ["title", "company", "targetRole", "sourceKind", "sourceUrl", "rawText",
    "requirementsOrigin", "status"] as const;
  const requirements = Array.isArray(local.requirements)
    ? local.requirements as Array<Record<string, unknown>> : [];
  return {
    ...Object.fromEntries(keys.map((key) => [key, local[key] ?? null])),
    requirements: requirements.map(({ sortOrder: _order, ...item }) => item),
  };
}

function importance(previous: JdRequirement | undefined, required: boolean): JdRequirementV2Importance {
  const known = previous?.v2Importance;
  if (known && (known === "must_have") === required) return known;
  return required ? "must_have" : "preferred";
}

function isRequired(item: JdRequirement): boolean {
  return item.v2Importance ? item.v2Importance === "must_have" : item.importance === "high";
}

function lines(values: readonly string[]): string[] {
  const cleaned = values.map((value) => value.trim()).filter(Boolean);
  if (cleaned.some((value) => value.length > MAX_REQUIREMENT_LENGTH)) {
    throw new Error("每条岗位要求不能超过 2000 个字符");
  }
  return [...new Set(cleaned)];
}

/** The address as typed, for a field that asks for nothing else. */
export function typedJobLink(value: string): string {
  const typed = value.trim();
  if (/\s/u.test(typed)) throw new Error("只粘贴网址本身，不要带其他文字");
  if (/^[^/:?#]+@[^/]+$/u.test(typed)) throw new Error("这是邮箱地址，不是申请页网址");
  if (typed && !/[.:]/u.test(typed)) throw new Error("岗位链接必须是完整的网址");
  const link = sourceUrl(value);
  if (!link) throw new Error("请粘贴申请页的网址");
  if (!new URL(link).hostname.includes(".")) throw new Error("岗位链接必须是完整的网址");
  return link;
}

function sourceUrl(value: string | null): string | null {
  const typed = value?.trim();
  if (!typed) return null;
  return normalizeJdSourceUrl(/^[a-z][a-z\d+.-]*:/iu.test(typed) ? typed : `https://${typed}`);
}

/** The form shows one requirement per line. */
function oneLine(text: string): string {
  return text.replace(/\s*\n\s*/gu, " ").trim();
}

function optional(value: string | null): string | null {
  return value?.trim() || null;
}
