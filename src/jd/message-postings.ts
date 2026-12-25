/**
 * Several jobs sent in one chat message, each with a line of its own that names it. A job keeps only
 * what stands with it; what cannot be told apart stays together rather than going to the wrong job.
 */
import { isEmployerName } from "./employer-words.js";
import { kindOf, layOut, MAX_POSTINGS } from "./message-layout.js";
import { ASKED } from "./posting-lines.js";
import { hasMarker, readShortLine, withoutMarker, type ShortLine } from "./posting-short-line.js";
import { englishPlace } from "./posting-place-en.js";
import { factsOf, isRoleName, namesPay, withoutFacts } from "./posting-vocabulary.js";
import { hasRequirementSections } from "./requirement-lines.js";
import type { PostingPart } from "./several-postings.js";

const LINK = /https?:\/\/[^\s<>"'，。；）)】]+/iu;
const MAX_TITLE = 60;
/** The pages of the employer itself are not another job. */
const OWN_SITE = /官网|主页|公众号|网站|博客|(?:产品|公司|团队)介绍|website|about us/iu;
/** "白班 8-10K" and "底薪 5-8K" are parts of one pay. */
const PART_OF_PAY = /班|底薪|提成|绩效|奖金|补贴|试用|转正|税[前后]|年终|级|档|^.{0,3}$/u;
/** "2. 已招满" holds the number of a job that is gone. */
const CLOSED = /^(?:(?:已经?|暂时?|名额)*(?:招满|已满|停招|关闭|结束|下架|暂停))/u;
const TITLED = /^(?:招聘|应聘)?(?:岗位|职位)(?:名称)?\s*[:：]\s*(\S.{1,40})$/u;
/** A numbered line that offers a job without naming it as jobs are named. */
const OFFERS = /岗位|机会|职位|经理|工程师|总监|\b(?:CTO|CEO|CFO|COO|HRBP|role|opening)\b/iu;
/** "We reward tenure with €1.5k" speaks of benefits, not of another job. */
const ADDRESSED = /^(?:we|you|our)\b/iu;
/** Money or an address: what a line about one job carries even when its name is not recognized. */
const MONEY = /(?<!\d)\d{2}\s*[kK](?![\p{L}\p{N}])(?!\s*(?:qps|tps))|[$£€¥￥]\s?\d/iu;
const linkIn = (text: string) => OWN_SITE.test(text) ? undefined : LINK.exec(text)?.[0];
const moneyIn = (text: string) => namesPay(text) ? factsOf(text).find(namesPay)?.trim() : MONEY.exec(text)?.[0];

/** A line that carries what belongs to one job: its pay, its link, its number or its name. */
export function belongsToAJob(line: string): boolean {
  return (namesPay(line) && factsOf(line).length > 0) || LINK.test(line) || Boolean(readShortLine(line));
}

interface Head { at: number; line: ShortLine | undefined; marked: boolean; sure: boolean }

export function messagePostings(lines: readonly string[]): PostingPart[] {
  const heads = headsOf(lines);
  if (heads.length < 2 || !(heads.some(({ line }) => line) || heads.every(({ marked }) => marked))) return [];
  // Requirements above the first name belong to a job that none of these is.
  if (lines.slice(0, heads[0]!.at).some((line) => hasRequirementSections(line))) return [];
  const places = layOut(lines, heads.map(({ at }) => at));
  const blocks = heads.map((head, index) => ({ ...head, shared: places[index]!.shared, own: lines.slice(places[index]!.from, places[index + 1]?.from).join("\n").trim() }));
  // Without pay, a link, a number or its own employer a block cannot be told from a line of a list.
  if (!blocks.every(({ own, line, sure }) => sure || line?.employer || line?.code || own.split("\n").some((text) => linkIn(text) || moneyIn(text)))) return [];
  const keys = new Set(blocks.map(({ line, own }) => line ? [line.role, line.employer, line.pay, line.link, line.code, line.place].join("|") : own));
  if (keys.size < 2) return [];
  return blocks.map(({ line, own, shared, at }) => ({
    title: line?.role ?? nameOf(lines[at]!), text: [...shared, ...(shared.length ? [""] : []), own].join("\n"),
  })).slice(0, MAX_POSTINGS);
}

/** What a line says besides its number, its link and its facts, when no job is recognized in it. */
export function nameOf(line: string): string {
  const said = withoutMarker(line.replace(/^#{1,6} +|\*\*/gu, "")).replace(new RegExp(LINK, "giu"), "").trim();
  const parts = withoutFacts(said).replace(/[\s|–—-]+$/u, "").split(/\s+[-–—|]\s+/u);
  const words = parts.filter((part) => parts.length < 2 || (kindOf(part) !== "place" && englishPlace(part) !== part)).join(" - ").split(/\s+/u).filter((word, _at, all) => all.length < 2 || !isEmployerName(word)).join(" ");
  return (words.replace(/^[\s，,。；;：:|｜/·–—-]+|[\s，,。；;：:|｜/·–—-]+$/gu, "") || said || line.trim()).slice(0, MAX_TITLE);
}

/** Lines that begin a job: a name with facts beside it, or a number in a list that carries them. */
function headsOf(lines: readonly string[]): Head[] {
  const sure = new Map([...titledLines(lines), ...cards(lines)]);
  const heads: Head[] = [];
  const unread: number[] = [];
  /** What the job being read carries already. */
  let link: string | undefined;
  let money: string | undefined;
  /** Numbered lines below a heading of requirements are items of it. */
  let asked = false;
  lines.forEach((text, at) => {
    const line = sure.get(at) ?? readShortLine(text);
    const marked = hasMarker(text);
    const facts = line ? [line.employer, line.place, line.pay, line.link, line.code].filter(Boolean).length : 0;
    const named = sure.has(at) || Boolean(line && !ASKED.test(line.role) && ((marked && !asked) || facts > 1));
    // Another link or another pay after a gap, or behind a number, is another job: it must not join the one above.
    const gap = !lines[at - 1]?.trim();
    // "支撑 20k 用户" among the duties is no pay.
    const pays = asked && !namesPay(text) ? undefined : moneyIn(text);
    const another = !named && !OWN_SITE.test(text) && !/薪|pay|salary/iu.test(text) && !((marked || asked) && ASKED.test(withoutMarker(text)))
      && ((gap || (marked && !asked))
        && [[linkIn(text), link], [pays, money]].some(([mine, theirs]) => mine && (marked || (theirs && mine !== theirs)))
        // A second pay range right below is another job's, gap or not.
        || (!asked && money !== undefined && namesPay(text) && moneyIn(text) !== money && !PART_OF_PAY.test(nameOf(text)))
        // So is a paragraph with a pay of its own above the first name.
        || (!heads.length && gap && moneyIn(text) !== undefined))
      && !kindOf(text) && !ADDRESSED.test(withoutMarker(text));
    if (named || another) {
      heads.push({ at, line: named ? line : undefined, marked, sure: sure.has(at) });
      link = money = undefined;
      asked = false;
    } else if (marked && !asked && !CLOSED.test(withoutMarker(text)) && (OFFERS.test(text) || !ASKED.test(withoutMarker(text)))) unread.push(at);
    asked ||= hasRequirementSections(text);
    link ??= linkIn(text);
    money ??= moneyIn(text);
  });
  return [...heads, ...skipped(lines, heads, unread)].sort((left, right) => left.at - right.at);
}

/** The items of the same numbered list that no job was recognized in: number 2 between jobs 1 and 3. */
function skipped(lines: readonly string[], heads: readonly Head[], unread: readonly number[]): Head[] {
  const counted = heads.flatMap(({ at }) => numberOf(lines[at]!) ?? []);
  if (counted.length < 2 && !(counted.length && unread.length)) return [];
  const style = counted[0]!.style;
  const known = new Set(counted.filter((item) => item.style === style).map(({ value }) => value));
  const [first, last] = [Math.min(...known), Math.max(...known)];
  return unread.flatMap((at) => {
    const own = numberOf(lines[at]!);
    if (!own || own.style !== style || known.has(own.value)) return [];
    const between = own.value > first && own.value < last;
    return between || OFFERS.test(lines[at]!) ? [{ at, line: undefined, marked: true, sure: true }] : [];
  });
}

function numberOf(line: string): { style: string; value: number } | undefined {
  const digits = /^\s*([（(]?)(\d{1,2})\s*([、)）.．])/u.exec(line);
  if (digits) return { style: `${digits[1]}${digits[3]}`, value: Number(digits[2]) };
  const sign = /^\s*([①-⑳])/u.exec(line)?.[1];
  if (sign) return { style: "①", value: sign.codePointAt(0)! - 0x245f };
  const han = /^\s*([一二三四五六七八九十])[、.．]/u.exec(line)?.[1];
  return han ? { style: "一", value: "一二三四五六七八九十".indexOf(han) + 1 } : undefined;
}

/** "岗位：后端开发工程师" in blocks of labelled lines; a single one is the name of the only job. */
function titledLines(lines: readonly string[]): Array<[number, ShortLine]> {
  const found = lines.flatMap((line, at): Array<[number, ShortLine]> => {
    const role = TITLED.exec(withoutMarker(line).trim())?.[1]?.replace(/\s*[\d一二两三四五若干]+\s*[名人]$/u, "").trim();
    return role && !/[，,。！？、]/u.test(role) ? [[at, { ...readShortLine(role), role: readShortLine(role)?.role ?? role }]] : [];
  });
  return found.length > 1 ? found : [];
}

/** Cards copied from a job site: a line that is nothing but the name, with its pay beside it or a few lines below. */
function cards(lines: readonly string[]): Array<[number, ShortLine]> {
  const names = lines.flatMap((line, at) => {
    const text = line.trim();
    return isRoleName(text) && !hasMarker(line) && !ASKED.test(text) && !/[，,：:]/u.test(text) ? [at] : [];
  });
  const found = names.filter((at, index) => {
    const own = lines.slice(at + 1, Math.min(names[index + 1] ?? lines.length, at + 7));
    return own.some((line) => kindOf(line) === "pay" || (line.length <= 40 && namesPay(line))) && !own.some((line) => hasRequirementSections(line) || readShortLine(line)?.pay);
  });
  const paid = lines.flatMap((line, at): Array<[number, ShortLine]> => {
    const read = hasMarker(line) ? undefined : readShortLine(line);
    return read?.pay && !ASKED.test(read.role) ? [[at, read]] : [];
  });
  return [...(found.length > 1 ? found.map((at): [number, ShortLine] => [at, { role: lines[at]!.trim() }]) : []), ...(paid.length > 1 ? paid : [])];
}
