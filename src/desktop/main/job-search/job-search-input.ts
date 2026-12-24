/** Checks what the renderer sends before anything is asked or written. */
import { MAX_UNSAVED } from "../../../job-search/search-state.js";
import { JOB_KINDS, type JobSearchQuery } from "../../../job-search/types.js";

const MAX_WORDS = 100;
const MAX_ID = 700;
/** More than anyone picks by hand; each one may need a request of its own. */
const MAX_IDS = 50;

export function searchInput(value: unknown): { query: JobSearchQuery; refresh: boolean } {
  const input = record(value, ["query", "refresh"]);
  if (input.refresh !== undefined && typeof input.refresh !== "boolean") throw new Error("搜索条件无效");
  return { query: queryInput(input.query), refresh: input.refresh === true };
}

export function queryInput(value: unknown): JobSearchQuery {
  const input = record(value, ["keyword", "city", "kind"]);
  const kind = JOB_KINDS.find((known) => known === input.kind);
  if (!kind) throw new Error("搜索条件无效");
  return { keyword: words(input.keyword), city: words(input.city), kind };
}

export function filterInput(value: unknown): { keyword: string; city: string } {
  const input = record(value, ["keyword", "city"]);
  return { keyword: words(input.keyword), city: words(input.city) };
}

export function dismissInput(value: unknown): { jobIds: string[]; dismissed: boolean } {
  const input = record(value, ["jobIds", "dismissed"]);
  if (typeof input.dismissed !== "boolean") throw new Error("岗位无效");
  return { jobIds: idsInput(input.jobIds), dismissed: input.dismissed };
}

export function idsInput(value: unknown): string[] {
  if (!Array.isArray(value) || value.length === 0) throw new Error("请先选择岗位");
  if (value.length > MAX_IDS) throw new Error("一次最多处理 50 个岗位");
  return [...new Set(value.map(idInput))];
}

/** A whole batch is named at once, which can be longer than the lists of the other requests. */
export function keepInput(value: unknown): { jobIds: string[]; keep: boolean } {
  const input = value as { jobIds?: unknown; keep?: unknown } | null;
  if (typeof input?.keep !== "boolean" || !Array.isArray(input.jobIds) || input.jobIds.length === 0 || input.jobIds.length > MAX_UNSAVED) {
    throw new Error("岗位无效");
  }
  return { jobIds: [...new Set(input.jobIds.map(idInput))], keep: input.keep };
}

export function idInput(value: unknown): string {
  if (typeof value !== "string" || !value || value.length > MAX_ID) throw new Error("岗位无效");
  return value;
}

export function addressInput(value: unknown): string {
  if (typeof value !== "string" || value.length > 2_000) throw new Error("请填写公司招聘页的网址");
  return value.trim();
}

function words(value: unknown): string {
  if (typeof value !== "string" || value.length > MAX_WORDS) throw new Error("搜索条件太长，请缩短到 100 字以内");
  return value.replace(/\s+/gu, " ").trim();
}

function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some((key) => !keys.includes(key))) {
    throw new Error("搜索条件无效");
  }
  return value as Record<string, unknown>;
}
