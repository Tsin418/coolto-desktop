/** The ways application forms want a date. */
export const DATE_STYLES = ["dash", "dot", "slash", "chinese", "month_first", "english"] as const;
export type DateStyle = typeof DATE_STYLES[number];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function isDateStyle(value: unknown): value is DateStyle {
  return DATE_STYLES.includes(value as DateStyle);
}

/** `value` is YYYY-MM, YYYY-MM-DD or "present"; anything else is kept as it is. */
export function formatDate(value: string, style: DateStyle): string {
  if (value === "present") return style === "english" || style === "month_first" ? "Present" : "至今";
  const [, year, month, day] = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/u.exec(value) ?? [];
  if (!year || !month) return value;
  if (style === "chinese") return `${year}年${Number(month)}月${day ? `${Number(day)}日` : ""}`;
  if (style === "month_first") return [month, day, year].filter(Boolean).join("/");
  if (style === "english") return `${MONTHS[Number(month) - 1] ?? month} ${day ? `${Number(day)}, ` : ""}${year}`;
  return [year, month, day].filter(Boolean).join(style === "dot" ? "." : style === "slash" ? "/" : "-");
}
