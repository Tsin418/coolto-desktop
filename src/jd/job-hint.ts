/** Tells apart jobs without a company: where each is, and the first thing its description says. */
import { headingKind, isRoleName } from "./posting-vocabulary.js";
import { withoutBullet } from "./posting-lines.js";

const LONGEST = 30;

export function jobHint(job: { title: string; location?: string | null | undefined; rawText?: string | null | undefined }): string {
  const said = (job.rawText ?? "").split("\n").map((line) => withoutBullet(line.trim())).map((line) => withoutKnown(line, [job.title, job.location ?? ""]))
    .find((line) => line.length >= 6 && line !== job.title && !isRoleName(line) && !/^https?:/iu.test(line)
      && !headingKind(line.replace(/[:：].*$/u, "")));
  const sentence = said && said.length > LONGEST ? `${said.slice(0, LONGEST)}…` : said;
  return [job.location?.trim(), sentence].filter(Boolean).join(" · ");
}

/** "北京 iOS开发 28-40K https://…" of a chat: name and city are shown beside it already. */
function withoutKnown(line: string, known: readonly string[]): string {
  const words = line.replace(/https?:\/\/\S+/giu, " ").trim();
  return known.map((word) => word.trim()).filter(Boolean)
    .reduce((text, word) => ` ${text} `.replace(` ${word} `, " ").trim(), words);
}
