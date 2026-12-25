import { headingKind } from "./posting-vocabulary.js";

const MARK = "[-*•·●▪◦‣–—►▶■□◆◇○➢√✓✔]|\\p{Extended_Pictographic}\\uFE0F?|\\d\\uFE0F?\\u20E3";
/** "3.5 years" and "9:30" are figures; a list number is not followed by another digit. */
const BULLET = new RegExp(
  `^\\s*(?:(?:${MARK})+|\\(?\\d{1,2}\\s*(?:[、)）]|[.．:：](?!\\d))|[（(]\\d{1,2}[)）]|[一二三四五六七八九十]{1,3}[、.．]|[①-⑳])\\s*`, "u");
const WRAPPED_LINE = 50;

export function hasBullet(line: string): boolean { return BULLET.test(line); }

export function withoutBullet(line: string): string {
  // Starts only where a run of marks starts; trying it at each of 50,000 commas took seconds.
  return line.replace(BULLET, "").replace(/(?<![；;，,])[；;，,]+$/u, "").trim();
}

/** Longer gaps mean nothing more, and the rules that look for words around them would take seconds. */
const LONGEST_GAP = /[^\S\n]{40,}/gu;

/** The lines of a posting: one item each, however the text was wrapped or run together. */
export function postingLines(rawText: string, keepHeadingMarks = false): string[] {
  const text = rawText.replace(/\r\n?/gu, "\n").replace(/[\u00a0\u3000]/gu, " ").replace(/[\u200b-\u200d\ufeff]/gu, "")
    .replace(LONGEST_GAP, (gap) => gap.slice(0, 40)).replace(/^#{1,6} +/gmu, keepHeadingMarks ? "## " : "").replace(/\*\*([^*\n]+)\*\*/gu, "$1");
  return numbered(unwrapped(text.split("\n")).flatMap(atHeadings).flatMap(atLabels).flatMap(atNumbers)
    .map((line) => line.replace(/^ +| +$/gu, "").replace(/^\t+|\t+$/gu, "")).filter((line) => line.trim()));
}

/** Plain-text mail breaks a long line; its rest is indented or goes on in lower case. */
function unwrapped(lines: readonly string[]): string[] {
  const joined: string[] = [];
  let length = 0;
  for (const line of lines) {
    const previous = joined.at(-1) ?? "";
    const goesOn = previous.trim() && length >= WRAPPED_LINE && !/[.!?:;。；：]\s*$/u.test(previous)
      && (/^[a-z]/u.test(line) || (hasBullet(previous) && /^\s{2,}[\p{L}\p{N}(]/u.test(line) && !hasBullet(line)));
    if (goesOn) joined[joined.length - 1] = `${previous.trimEnd()} ${line.trim()}`;
    else joined.push(line);
    length = line.length;
  }
  return joined;
}

/** Text copied as one line still has its headings: "…。任职要求：1、…". */
function atHeadings(line: string): string[] {
  return line.replace(/(?<=[\s。；;！!）)])(\p{Script=Han}{2,12})(?=[:：])|(?<=[.;!?)] +)([A-Z][A-Za-z' &]{2,40})(?=:)/gu,
    (name: string) => headingKind(name) ? `\n${name}` : name).split("\n");
}

const LABEL = "(?:招聘|所属)?(?:岗位|职位|公司|企业)(?:名称)?|(?:工作|上班|办公)?(?:地点|城市|地址)|薪[资酬水](?:范围|待遇)?|待遇|(?:投递|岗位|职位|申请)?链接|经验|学历";
const BOXED_LABEL = new RegExp(`[【\\[]\\s*(${LABEL})\\s*[】\\]]\\s*[:：]?\\s*(?=[^\\s【\\[])`, "gu");
const INLINE_LABEL = new RegExp(`(?<=[\\s，,；;|｜])(?=(?:${LABEL})\\s*[:：])`, "gu");

/** "【岗位】后端开发【公司】飞鸟云" and "岗位：后端开发 公司：飞鸟云" say one thing after another. */
export function atLabels(line: string): string[] {
  if (line.length > 400) return [line];
  const parts = line.replace(BOXED_LABEL, "\n$1：").split(/\n/u).flatMap((part) => part.split(INLINE_LABEL))
    .map((part) => part.replace(/[\s，,；;|｜]+$/u, "")).filter((part) => part.trim());
  return parts.length > 1 ? parts : parts.length && BOXED_LABEL.test(line) ? parts : [line];
}

/** One paragraph often holds a whole numbered list: "1、…；2、…", or "1.… 2.… 3.…". */
function atNumbers(line: string): string[] {
  const parts = line.split(/(?<=[；;。.])\s*(?=(?:\d{1,2}\s*[、．)）]|\d{1,2}\.\s|[（(]\d{1,2}[)）]))/u);
  return parts.flatMap((part) => {
    const marks = [...part.matchAll(/(?<=^|[\s:：])(\d{1,2})(?:[、)）]|[.．](?!\d))/gu)];
    const start = marks.findIndex((mark, index) => mark[1] === "1" && marks[index + 1]?.[1] === "2");
    if (start < 0) return [part];
    const cuts = [0];
    for (let next = 1, index = start; index < marks.length; index += 1) {
      if (Number(marks[index]![1]) === next) { cuts.push(marks[index]!.index); next += 1; }
    }
    return cuts.map((cut, index) => part.slice(cut, cuts[index + 1]));
  });
}

/** "1.3年以上经验" is item 1 when item 2 follows it, and one and a third otherwise. */
function numbered(lines: readonly string[]): string[] {
  const number = (line: string | undefined) => Number(/^\s*(\d{1,2})[.．、]/u.exec(line ?? "")?.[1] ?? Number.NaN);
  return lines.map((line, index) => {
    if (!/^\s*\d{1,2}[.．]\d/u.test(line)) return line;
    const own = number(line);
    return number(lines[index - 1]) === own - 1 || number(lines[index + 1]) === own + 1
      ? line.replace(/^(\s*\d{1,2}[.．])/u, "$1 ") : line;
  });
}

/** "1、熟悉接口测试" ends like the name of a job and is a requirement. */
export const ASKED = /^(?:负责|熟悉|熟练|精通|掌握|了解|具备|具有|拥有|参与|协助|配合|完成|编写|跟进|对接|担任|承担|从事|擅长|善于|制定|搭建|支持(?!工程师|专员)|有(?![机色限]))/u;
