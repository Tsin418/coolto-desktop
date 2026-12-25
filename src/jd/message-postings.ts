/**
 * Several jobs sent in one chat message, each with a line of its own that names it. A job keeps only
 * what stands with it; above the first one, only what cannot belong to a single job is shared.
 */
import { legalCompanyName } from "./posting-employer.js";
import { ASKED } from "./posting-lines.js";
import { factsOf, namesPay } from "./posting-vocabulary.js";
import { hasMarker, readShortLine, withoutMarker, type ShortLine } from "./posting-short-line.js";
import { hasRequirementSections } from "./requirement-lines.js";
import type { PostingPart } from "./several-postings.js";

const LINK = /https?:\/\//iu;
const SHARED = /^\s*(?:(?:招聘)?(?:公司|企业)(?:名称)?|(?:工作)?(?:地点|城市|地址)|投递邮箱|邮件标题)\s*[:：]/u;
const MAX_TITLE = 60;

/** A line that carries what belongs to one job: its pay, its link, its number or its name. */
export function belongsToAJob(line: string): boolean {
  return (namesPay(line) && factsOf(line).length > 0) || LINK.test(line) || Boolean(readShortLine(line));
}

interface Head { at: number; line: ShortLine | undefined; marked: boolean }

export function messagePostings(lines: readonly string[]): PostingPart[] {
  const heads = headsOf(lines);
  if (heads.length < 2 || !(heads.some(({ line }) => line) || heads.every(({ marked }) => marked))) return [];
  const blocks = heads.map((head, index) => ({ ...head, own: lines.slice(head.at, heads[index + 1]?.at).join("\n").trim() }));
  // Without pay, a link, a number or its own employer a block cannot be told from a line of a list.
  if (!blocks.every(({ own, line }) => line?.employer || line?.code || LINK.test(own) || own.split("\n").some(namesPay))) return [];
  const keys = new Set(blocks.map(({ line, own }) => line ? [line.role, line.employer, line.pay, line.link, line.code, line.place].join("|") : own));
  if (keys.size < 2) return [];
  const shared = lines.slice(0, heads[0]!.at)
    .filter((line) => (SHARED.test(line) || legalCompanyName(line).length > 0) && !LINK.test(line) && !namesPay(line));
  return blocks.map(({ line, own }) => ({
    title: line?.role ?? withoutMarker(own.split("\n", 1)[0]!).replace(/https?:\/\/\S+/giu, "").trim().slice(0, MAX_TITLE),
    text: [...shared, ...(shared.length ? [""] : []), own].join("\n"),
  })).slice(0, 30);
}

/** Money or an address: what a line about one job carries even when its name is not recognized. */
const MONEY = /(?<!\d)\d{2}\s*[kK](?![\p{L}\p{N}])(?!\s*(?:qps|tps))|[$£€¥￥]\s?\d/iu;
const linkIn = (text: string) => /https?:\/\/[^\s<>"'，。；）)】]+/iu.exec(text)?.[0];
const moneyIn = (text: string) => namesPay(text) ? factsOf(text).find(namesPay)?.trim() : MONEY.exec(text)?.[0];

/** Lines that begin a job: a name with facts beside it, or a number in a list that carries them. */
function headsOf(lines: readonly string[]): Head[] {
  const heads: Head[] = [];
  /** What the job being read carries already. */
  let link: string | undefined;
  let money: string | undefined;
  /** Numbered lines below a heading of requirements are items of it. */
  let asked = false;
  lines.forEach((text, at) => {
    const line = readShortLine(text);
    const marked = hasMarker(text);
    const named = line && !ASKED.test(line.role)
      && (marked || [line.employer, line.place, line.pay, line.link, line.code].filter(Boolean).length > 1);
    // Another link or another pay after a gap, or behind a number, is another job: it must not join the one above.
    const gap = !lines[at - 1]?.trim();
    const another = !named && !SHARED.test(text) && !/薪|pay|salary/iu.test(text) && !((marked || asked) && ASKED.test(withoutMarker(text)))
      && ((gap || (marked && !asked))
        && [[linkIn(text), link], [moneyIn(text), money]].some(([mine, theirs]) => mine && (marked || (theirs && mine !== theirs)))
        // A second pay range right below is another job's, gap or not.
        || (!asked && money !== undefined && namesPay(text) && moneyIn(text) !== money)
        // So is a paragraph with a pay of its own above the first name.
        || (!heads.length && gap && moneyIn(text) !== undefined));
    if (named || another) {
      heads.push({ at, line: named ? line : undefined, marked });
      link = money = undefined;
      asked = false;
    }
    asked ||= hasRequirementSections(text);
    link ??= linkIn(text);
    money ??= moneyIn(text);
  });
  return heads;
}
