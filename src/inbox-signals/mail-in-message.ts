/** The header lines mail programs show above a mail, by the field they name. */
const FIELDS: readonly [string, RegExp][] = [
  ["from", /^(?:from|发件人|寄件者|寄件人)\s*[:：]/iu],
  ["to", /^(?:to|收件人|收件者)\s*[:：]/iu],
  ["subject", /^(?:subject|主题|主旨|标题)\s*[:：]/iu],
  ["date", /^(?:date|sent|发送时间|发件时间|时间|日期|寄件日期)\s*[:：]/iu],
];
const NEAR = 8;

/** The first line of a message the tracker writes for a mail the user put into its dialog. */
export const MAIL_UPDATE_REQUESTS = [
  "请根据这封邮件更新投递进度：",
  "Update my application tracker from this email:",
] as const;

/**
 * Whether a message carries a mail: a From line with a subject or date line next to it. The words
 * of a mail are somebody else's, so a run that carries one gets only the tools a mail needs.
 */
export function carriesMail(text: string): boolean {
  if (MAIL_UPDATE_REQUESTS.some((line) => text.trimStart().startsWith(line))) return true;
  const recent: { field: string; line: number }[] = [];
  const lines = text.split("\n");
  for (let line = 0; line < lines.length; line += 1) {
    const value = lines[line]!.replace(/^[\s>*|]+/u, "").slice(0, 60).replace(/\*/gu, "");
    const field = FIELDS.find(([, pattern]) => pattern.test(value))?.[0];
    if (!field) continue;
    while (recent[0] && line - recent[0].line > NEAR) recent.shift();
    recent.push({ field, line });
    const fields = new Set(recent.map((item) => item.field));
    if (fields.has("from") && (fields.has("subject") || fields.has("date"))) return true;
  }
  return false;
}
