import { resolveInstant } from "../tracker/zoned-instant.js";

/**
 * Reminder and deadline times come from mail ("by 12 March"). A date-only or
 * offset-less value is the user's own calendar day and clock (this computer's
 * zone; a date alone means 00:00, and callers give reminders 09:00), never UTC
 * midnight. Returns UTC ISO.
 */
export function userLocalInstant(value: string, label: string): string {
  const time = resolveInstant(value, undefined, { allowDateOnly: true });
  if (!Number.isFinite(time)) {
    throw new Error(
      `${label}必须是 ISO-8601 日期或时间，例如 2026-03-12、2026-03-12T09:00 或 ` +
      "2026-03-12T09:00:00+08:00；无时区偏移时按用户本机时区解释",
    );
  }
  return new Date(time).toISOString();
}
