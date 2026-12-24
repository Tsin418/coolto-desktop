import type { JdFormInput } from "../../../jd/library-types.js";

const FORM_KEYS = new Set([
  "title", "rawText", "company", "location", "sourceUrl", "required", "preferred", "sourceKind",
]);
/** Above every limit the service checks, so its message with the real limit is what a user sees. */
const MAX_FIELD_LENGTH = 500_000;
const MAX_LIST_LENGTH = 2000;
const MAX_LINK_LENGTH = 4096;

export function parseJdId(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("jdId 不能为空");
  return value.trim();
}

export function parseJdProposalId(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("proposalId 不能为空");
  return value.trim();
}

export function parseJobLink(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > MAX_LINK_LENGTH) throw new Error("只接受完整的 HTTPS 链接");
  return value.trim();
}

export function parseJdForm(value: unknown): JdFormInput {
  const record = object(value, FORM_KEYS, "岗位信息");
  return {
    title: text(record.title, "title"), rawText: text(record.rawText, "rawText"),
    company: nullableText(record.company, "company"),
    location: nullableText(record.location, "location"),
    sourceUrl: nullableText(record.sourceUrl, "sourceUrl"),
    required: textList(record.required, "required"),
    preferred: textList(record.preferred, "preferred"),
    ...record.sourceKind === "pasted" || record.sourceKind === "imported" ? { sourceKind: record.sourceKind } : {},
  };
}

export function parseJdUpdate(value: unknown): { jdId: string; changes: JdFormInput } {
  const record = object(value, new Set(["jdId", "changes"]), "岗位修改请求");
  return { jdId: parseJdId(record.jdId), changes: parseJdForm(record.changes) };
}

export function parseJdStatus(value: unknown): { jdId: string; archived: boolean } {
  const record = object(value, new Set(["jdId", "archived"]), "岗位归档请求");
  if (typeof record.archived !== "boolean") throw new Error("archived 必须是布尔值");
  return { jdId: parseJdId(record.jdId), archived: record.archived };
}

function object(value: unknown, keys: ReadonlySet<string>, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label}无效`);
  const record = value as Record<string, unknown>;
  const unknown = Object.keys(record).find((key) => !keys.has(key));
  if (unknown) throw new Error(`${label}包含未知字段：${unknown}`);
  return record;
}

function text(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length > MAX_FIELD_LENGTH) throw new Error(`${field} 无效`);
  return value;
}

function nullableText(value: unknown, field: string): string | null {
  return value === null || value === undefined ? null : text(value, field);
}

function textList(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || value.length > MAX_LIST_LENGTH) throw new Error(`${field} 无效`);
  return value.map((item) => text(item, field));
}
