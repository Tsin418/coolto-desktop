import { MAX_VALID_DAYS } from "../../../agent-task/task-expiry.js";
import { isBoardProvider, MAX_SOURCE_KEY_CHARS } from "../../../job-search/boards/board-address.js";
import type { MailScheduleLoopPrepareInput, ResumeJobLoopPrepareInput } from "../../shared/types.js";

const MAX_SOURCES = 20;

/** The dialogs check first; this only stops a window that sends something else. */
export function parseTaskId(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > 200) throw new Error("ID 无效");
  return value.trim();
}

export function parseResumeJobLoopInput(value: unknown): ResumeJobLoopPrepareInput {
  const input = object(value, ["goal", "resumeId", "sources", "applicationDomains", "validDays"]);
  if (!Array.isArray(input.sources) || !input.sources.length || input.sources.length > MAX_SOURCES) {
    throw new Error(`请填写 1 到 ${MAX_SOURCES} 家公司的招聘页`);
  }
  return {
    goal: goal(input.goal),
    resumeId: text(input.resumeId, 200),
    sources: input.sources.map((source) => {
      const item = object(source, ["provider", "sourceKey", "company"]);
      if (!isBoardProvider(item.provider)) throw new Error("这个招聘页的地址无效，请重新添加");
      return {
        provider: item.provider,
        sourceKey: text(item.sourceKey, MAX_SOURCE_KEY_CHARS), company: text(item.company, 300),
      };
    }),
    applicationDomains: strings(input.applicationDomains, 50),
    validDays: validDays(input.validDays),
  };
}

export function parseMailScheduleLoopInput(value: unknown): MailScheduleLoopPrepareInput {
  const input = object(value, [
    "goal", "directions", "browserWebmail", "mailConnectionIds", "allowedDomains",
    "pollIntervalMinutes", "validDays",
  ]);
  const directions = [...new Set(strings(input.directions, 2))]
    .filter((item): item is "received" | "sent" => item === "received" || item === "sent");
  if (!directions.length) throw new Error("请至少选择收件或发件");
  const poll = input.pollIntervalMinutes;
  if (!Number.isInteger(poll) || Number(poll) < 5 || Number(poll) > 1440) {
    throw new Error("检查间隔要在 5 分钟到 24 小时之间");
  }
  if (typeof input.browserWebmail !== "boolean") throw new Error(BROKEN);
  return {
    goal: goal(input.goal), directions,
    browserWebmail: input.browserWebmail,
    mailConnectionIds: strings(input.mailConnectionIds, 20),
    allowedDomains: strings(input.allowedDomains, 50),
    pollIntervalMinutes: Number(poll),
    validDays: validDays(input.validDays),
  };
}

const BROKEN = "任务设置不完整，请返回检查后再试";

function object(value: unknown, allowed: string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some((key) => !allowed.includes(key))) throw new Error(BROKEN);
  return value as Record<string, unknown>;
}

function goal(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("请写下这个任务要做什么");
  if (value.length > 4000) throw new Error("任务说明太长了，请控制在 4000 个字以内");
  return value.trim();
}

function text(value: unknown, max: number): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error(BROKEN);
  return value.trim();
}

function strings(value: unknown, max: number): string[] {
  if (!Array.isArray(value) || value.length > max ||
      value.some((entry) => typeof entry !== "string" || entry.length > 500)) throw new Error(BROKEN);
  return value.map((entry: string) => entry.trim()).filter(Boolean);
}

function validDays(value: unknown): number {
  if (!Number.isInteger(value) || Number(value) < 1 || Number(value) > MAX_VALID_DAYS) {
    throw new Error(`运行天数要在 1 到 ${MAX_VALID_DAYS} 天之间`);
  }
  return Number(value);
}
