/**
 * Which lines around the names of several jobs go with which job. A link or a city stands above its job
 * in one message and below it in the next, so the first job shows how this one was written.
 */
import { isEmployerName } from "./employer-words.js";
import { legalCompanyName, writesForSomebody } from "./posting-employer.js";
import { readShortLine } from "./posting-short-line.js";
import { namesPay, withoutFacts, ZH_PLACES } from "./posting-vocabulary.js";

/** What a line says about a job when it says nothing else. */
export type LineKind = "company" | "place" | "pay" | "link";

const LINK = /https?:\/\/\S+/giu;
const LINK_LABEL = /^(?:(?:岗位|职位|投递|申请|内推|报名|网申|详情)?(?:链接|网址|入口|地址|详情)|投递|link|apply(?: here)?|详见|戳)?\s*[:：👉-]?\s*$/iu;
const COMPANY = /^(?:招聘|所属)?(?:公司|企业)(?:名称|全称)?\s*[:：]\s*\S/u;
const PLACE = /^(?:工作|上班|办公)?(?:地点|城市|地址)\s*[:：]\s*\S/u;
const PAY = /^(?:薪[资酬水]|待遇|工资|月薪|年薪)/u;
const FRAME = /^[\s【\[（(]+|[\s】\]）):：]+$/gu;
const HOW_TO_APPLY = /^\s*(?:投递邮箱|邮件标题)\s*[:：]/u;
/** A job has a handful of such lines; a longer run is no part of one. */
const MAX_FACTS = 8;
const MAX_ABOVE = 40;
const NAMED_IN = /(?:[是为叫：:，,\s]|^)((?:(?![是为叫])[\p{Script=Han}A-Za-z]){2,16}(?:[（(]\p{Script=Han}{2,6}[)）])?[\p{Script=Han}]{0,10}有限(?:责任)?公司)/u;
/** "松果科技招人啦！", "【飞鸟云春招内推】". */
const CALLS = /^[\s【\[]*([\p{Script=Han}A-Za-z]{2,16}?)(?:正在|现|急)?(?:招人|招聘|招募|诚聘|急招|内推|校招|春招|秋招|社招|(?:20)?\d{2}\s*届?)/u;
const FOR_OTHERS = /人力|人才|猎头|劳务|外包|咨询/u;

export function kindOf(line: string): LineKind | undefined {
  const text = line.replace(/^\s*\p{Extended_Pictographic}️?/u, "").trim();
  if (!text || text.length > 300) return undefined;
  const bare = text.replace(LINK, "").trim();
  if (bare !== text) return LINK_LABEL.test(bare) ? "link" : undefined;
  if (COMPANY.test(text) || isEmployerName(text.replace(FRAME, "")) || legalCompanyName(text)[0] === text) return "company";
  if (PLACE.test(text) || ZH_PLACES.exec(text)?.[0] === text.replace(FRAME, "").replace(/(?:岗位|地区)$/u, "")) return "place";
  return namesPay(text) && (PAY.test(text) || !withoutFacts(text)) ? "pay" : undefined;
}

export interface Block { from: number; shared: string[] }
interface Header { line: string; at: number; wide: boolean }

/** Words that announce jobs; anything else beside "地点：深圳" above the list may be a job of its own. */
const INTRO = /[：:！!。~]$|招|岗位|职位|机会|我们|大家|内推|公司|\b(?:hiring|roles?|jobs?|openings|hi|hello)\b/iu;

/**
 * Where the text of each job begins, and what stands above the jobs that holds for it too. Lines
 * before `after` are a job of their own and lend nothing.
 */
export function layOut(lines: readonly string[], heads: readonly number[], after = 0): Block[] {
  const blank = (at: number) => !lines[at]?.trim();
  const above = heads.map((head, index) => attributesAbove(lines, head, index ? heads[index - 1]! + 1 : after));
  const touching = new Set(above[0]!.filter(({ at }) => !lines.slice(at, heads[0]).some((line) => !line.trim())).map(({ kind }) => kind));
  const apart = new Set(above[0]!.map(({ kind }) => kind));
  const everyLink = above.every((found) => found.some(({ kind }) => kind === "link"));
  const carried = new Map<LineKind, Header>();
  for (const [at, line] of lines.slice(0, heads[0]).entries()) {
    const kind = at < Math.max(after, heads[0]! - MAX_ABOVE) ? undefined : kindOf(line);
    if ((kind === "company" || kind === "place") && announces(lines, at)) carried.set(kind, { line, at, wide: !touches(lines, at, heads[0]!) });
  }
  const blocks = heads.map((head, index): Block => {
    let from = head;
    for (const { at, kind } of above[index]!) {
      const joined = touches(lines, at, head);
      const opens = opensParagraph(lines, at, above[index]!);
      const mine = joined ? index === 0 || opens || touching.has(kind) : opens && index > 0 && kind !== "pay" && (kind === "link" ? everyLink : apart.has(kind));
      if (!mine && !(index === 0 && !joined && kind === "link" && everyLink)) break;
      from = at;
      if (kind === "company" || kind === "place") carried.set(kind, { line: lines[at]!, at, wide: !joined });
    }
    const shared = [...carried.values()].filter(({ at, wide }) => at < from && (wide || touches(lines, at, head))).map(({ line }) => line);
    return { from, shared };
  });
  const top = lines.slice(after, blocks[0]!.from);
  const common = top.filter((line) => HOW_TO_APPLY.test(line));
  const employer = carried.has("company") ? undefined : employerAbove(top);
  const owns = blocks.map(({ from }, index) => lines.slice(from, blocks[index + 1]?.from));
  // Once a job names its own employer, the one above is certain only for the job right below it.
  const named = owns.some((own) => says(own).has("company"));
  return blocks.map(({ from, shared }, index) => {
    const above = employer && (!named || (index === 0 && !blank(from - 1))) ? [`公司：${employer}`] : [];
    return { from, shared: [...withoutOwn([...above, ...shared], owns[index]!), ...common] };
  });
}

/** What a job says about itself wins over what stands above all of them. */
function withoutOwn(shared: readonly string[], own: readonly string[]): string[] {
  const said = says(own);
  return shared.filter((text) => !said.has(kindOf(text)));
}

function says(own: readonly string[]): Set<LineKind | undefined> {
  const line = own.map((text) => readShortLine(text)).find(Boolean);
  return new Set([...own.flatMap((text) => kindOf(text) ?? []), ...(line?.employer ? ["company" as const] : []), ...(line?.place ? ["place" as const] : [])]);
}

/** The lines right above a name that only state a fact, nearest first. Gaps do not end them. */
function attributesAbove(lines: readonly string[], head: number, from: number): Array<{ at: number; kind: LineKind }> {
  const found: Array<{ at: number; kind: LineKind }> = [];
  for (let at = head - 1; at >= from && found.length < MAX_FACTS; at -= 1) {
    if (!lines[at]!.trim()) continue;
    const kind = kindOf(lines[at]!);
    if (!kind) break;
    found.push({ at, kind });
  }
  return found;
}

/** Only facts stand between this line and the gap above it: it cannot end the job before. */
function opensParagraph(lines: readonly string[], at: number, facts: ReadonlyArray<{ at: number }>): boolean {
  let top = at;
  while (facts.some((other) => other.at === top - 1)) top -= 1;
  return top === 0 || !lines[top - 1]!.trim();
}

/** The lines above this one in its paragraph only announce jobs. */
function announces(lines: readonly string[], at: number): boolean {
  for (let above = at - 1; above >= 0 && lines[above]!.trim(); above -= 1) {
    if (!kindOf(lines[above]!) && !INTRO.test(lines[above]!.trim())) return false;
  }
  return true;
}

function touches(lines: readonly string[], at: number, head: number): boolean {
  return !lines.slice(at, head).some((line) => !line.trim());
}

/** "我们公司是…有限公司，目前在招：". An agency's own name is not who hires. */
function employerAbove(top: readonly string[]): string | undefined {
  if (writesForSomebody(top)) return undefined;
  const names = new Set(top.flatMap((line) => {
    const calls = CALLS.exec(line)?.[1]?.trim();
    const name = legalCompanyName(line)[0] ?? NAMED_IN.exec(line)?.[1] ?? (calls && isEmployerName(calls) ? calls : undefined);
    return name && !FOR_OTHERS.test(name) ? [name] : [];
  }));
  return names.size === 1 ? [...names][0] : undefined;
}

/** More jobs than this in one text are not read; the box says so. */
export const MAX_POSTINGS = 100;
