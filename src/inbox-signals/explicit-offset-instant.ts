// Webmail shows local, often year-less times; without an explicit offset the
// stored instant would depend on the machine's time zone.
const EXPLICIT_OFFSET_DATE_TIME = new RegExp(
  "^(\\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])T([01]\\d|2[0-3]):[0-5]\\d" +
  "(?::[0-5]\\d(?:\\.\\d{1,9})?)?(?:Z|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$", "u",
);

/** Parses a capture time that names its own offset and returns it as UTC ISO. */
export function parseExplicitOffsetInstant(value: string): string {
  const match = EXPLICIT_OFFSET_DATE_TIME.exec(value);
  const calendar = new Date(0);
  if (match) calendar.setUTCFullYear(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const time = match && calendar.getUTCDate() === Number(match[3])
    ? Date.parse(value) : Number.NaN;
  if (!Number.isFinite(time)) {
    throw new Error(
      "receivedAt 必须是带显式时区偏移的 ISO-8601 时间（Z 或 ±HH:MM），例如 2026-08-22T10:00:00+08:00；" +
      "请按页面时间证据补全年份与时区后重试，页面无法确定年份或时区时先向用户确认，不要猜测",
    );
  }
  return new Date(time).toISOString();
}
