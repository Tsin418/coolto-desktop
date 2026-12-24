import type { ModelUsage } from "../../../agent/model-usage.js";
import type { AiUsagePrice, AiUsageRow, AiUsageView } from "../../shared/types/ai-usage.js";

/** Every time zone is a whole number of quarter hours off UTC, so days can be cut from these. */
export const SLOT_MS = 15 * 60_000;
/** The month shown is the longest period: 31 days, and some to spare. */
const KEPT_DAYS = 40;

export interface UsageSlot {
  slot: number;
  server: string;
  model: string;
  requests: number;
  input: number;
  output: number;
  cacheRead: number;
  unreported: number;
  failed: number;
}

export interface UsageFile {
  slots: UsageSlot[];
  prices: Array<AiUsagePrice>;
}

export function addUsage(file: UsageFile, usage: ModelUsage): void {
  const slot = Math.floor(usage.at / SLOT_MS);
  let entry = file.slots.find((item) => item.slot === slot && item.server === usage.server && item.model === usage.model);
  if (!entry) {
    file.slots = file.slots.filter((item) => item.slot > slot - KEPT_DAYS * 96);
    entry = { slot, server: usage.server, model: usage.model, requests: 0, input: 0, output: 0, cacheRead: 0,
      unreported: 0, failed: 0 };
    file.slots.push(entry);
  }
  entry.requests += 1;
  entry.input += usage.input;
  entry.output += usage.output;
  entry.cacheRead += usage.cacheRead;
  if (usage.outcome !== "counted") entry[usage.outcome] += 1;
}

/** Today, the last seven days and this month, as the clock of this computer cuts them now. */
export function summarize(file: UsageFile, now: Date): AiUsageView {
  const day = (offset: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset).getTime();
  const since = (from: number) => rows(file, Math.floor(from / SLOT_MS));
  return {
    today: since(day(0)),
    week: since(day(-6)),
    month: since(new Date(now.getFullYear(), now.getMonth(), 1).getTime()),
    prices: file.prices.map((price) => ({ ...price })),
  };
}

function rows(file: UsageFile, first: number): AiUsageRow[] {
  const byModel = new Map<string, AiUsageRow>();
  for (const { slot, server, model, ...counts } of file.slots) {
    if (slot < first) continue;
    const key = `${server}\n${model}`;
    const row = byModel.get(key) ??
      { server, model, requests: 0, input: 0, output: 0, cacheRead: 0, unreported: 0, failed: 0 };
    for (const field of ["requests", "input", "output", "cacheRead", "unreported", "failed"] as const) {
      row[field] += counts[field];
    }
    byModel.set(key, row);
  }
  return [...byModel.values()].sort((a, b) => b.input + b.output - a.input - a.output || a.model.localeCompare(b.model));
}

/** What a damaged or foreign file still holds that can be counted. */
export function parseUsageFile(text: string): UsageFile {
  const value = JSON.parse(text) as Partial<UsageFile> | null;
  const number = (item: unknown) => typeof item === "number" && Number.isFinite(item) && item >= 0;
  return {
    slots: (Array.isArray(value?.slots) ? value.slots : []).filter((item) => item &&
      typeof item.server === "string" && typeof item.model === "string" &&
      [item.slot, item.requests, item.input, item.output, item.cacheRead, item.unreported, item.failed].every(number)),
    prices: (Array.isArray(value?.prices) ? value.prices : []).filter((item) => item &&
      typeof item.server === "string" && typeof item.model === "string"),
  };
}
