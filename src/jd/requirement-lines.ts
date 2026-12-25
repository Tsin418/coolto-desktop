/**
 * Splits a pasted job posting into requirement lines without a model, so a job added by hand can
 * still be matched. Every line is copied from the text as it stands; nothing is reworded.
 */
import { hasBullet, postingLines, withoutBullet } from "./posting-lines.js";
import { isMarkedHeading, markedHeadingKind, withoutHeadingMark } from "./posting-marked-heading.js";
import { readShortLine } from "./posting-short-line.js";
import { factsOf, headingKind, isPageButton, namesPay, withoutFacts, type PostingHeading, type PostingSection } from "./posting-vocabulary.js";

export { readJdTextHints, type JdTextHints } from "./posting-identity.js";

export interface JdRequirementLines {
  /** What the posting asks for, duties included. */
  required: string[];
  /** What it calls an advantage. */
  preferred: string[];
}

interface Item { section: PostingSection; text: string }
interface Block { kind: PostingHeading; name: string; lines: string[] }

export const MAX_JD_REQUIREMENT_LINES = 50;
export const MAX_JD_REQUIREMENT_LENGTH = 500;

const PREFERRED_LINE = /优先|加分|更佳|nice to have|preferred|\ba plus\b|\bbonus\b/iu;
const ASKS = /经验|能力|学历|专业|熟悉|熟练|掌握|了解|精通|具备|负责|参与|优先|本科|大专|硕士|experience|degree|knowledge|\bability|\bskill|\byears\b|familiar|fluent|preferred|\ba plus\b/iu;
const DUTIES = /职责|内容|负责|做|responsib|duties|\bdo(?:ing)?$|\bown$|\bwill$/iu;
/** "岗位职责及要求" holds both, so nothing under it is certain to be a duty. */
const ASKS_FOR = /要求|资格|条件|技能|requirement|qualification|skill/iu;
const LABEL_LENGTH = 14;

export function splitRequirementLines(rawText: string): JdRequirementLines {
  const lines = postingLines(rawText, true);
  const sectioned = readSections(lines);
  // Without any heading, only what the posting itself lists is certain to be a requirement.
  const found = sectioned ?? lines.filter((line, at) => hasBullet(line) && !isAside(line) && !namesJob(line, at))
    .map((line): Item => ({ section: "required", text: withoutBullet(line) }));
  const result: JdRequirementLines = { required: [], preferred: [] };
  const seen = new Set<string>();
  for (const { section, text } of found) {
    if (section === "other" || text.length < 2 || seen.has(text)) continue;
    if (seen.size >= MAX_JD_REQUIREMENT_LINES) break;
    seen.add(text);
    const target = section === "preferred" || PREFERRED_LINE.test(text) ? "preferred" : "required";
    result[target].push(text.slice(0, MAX_JD_REQUIREMENT_LENGTH));
  }
  return result;
}

/** "2、北京 iOS开发 28-40K": the number of the job in the message it came from. */
function namesJob(line: string, at: number): boolean {
  const read = readShortLine(line);
  return read !== undefined && (at === 0 || read.pay !== undefined);
}

/** The lines that stand under a heading of duties: what the job does, not what it asks for. */
export function dutyLines(rawText: string): ReadonlySet<string> {
  const lines = blocksOf(postingLines(rawText, true)).filter(({ kind, name }) => kind === "required" && DUTIES.test(name) && !ASKS_FOR.test(name))
    .flatMap((block) => itemsOf(block.lines));
  return new Set(lines.map((line) => line.slice(0, MAX_JD_REQUIREMENT_LENGTH)));
}

/** Whether a text describes one job under headings, or only mentions jobs. */
export function hasRequirementSections(rawText: string): boolean {
  return blocksOf(postingLines(rawText, true)).some(({ kind }) => kind === "required" || kind === "container");
}

function readSections(lines: readonly string[]): Item[] | undefined {
  const blocks = blocksOf(lines);
  if (!blocks.some(({ kind }) => kind !== "field")) return undefined;
  return blocks.flatMap((block, index) => {
    const section = block.kind === "container" ? "required" : block.kind;
    if (section === "other" || section === "field") return [];
    return introduces(block, blocks[index + 1]) ? [] : itemsOf(block.lines).map((text) => ({ section, text }));
  });
}

/** Prose or tags under "职位描述" and "About the job", before the duties have a heading of their own. */
function introduces(block: Block, next: Block | undefined): boolean {
  if (block.kind !== "container" || block.lines.some(hasBullet)) return false;
  return !/\p{Script=Han}/u.test(block.name) || (next?.kind === "required" && DUTIES.test(next.name));
}

/** Each heading with the lines below it. A labelled fact inside a list does not end the list. */
function blocksOf(lines: readonly string[]): Block[] {
  const blocks: Block[] = [];
  for (const [index, line] of lines.entries()) {
    const { heading, name, rest } = readHeading(line);
    if (!heading) {
      // A heading of its own words divides a list; with nothing below it, it is an item in bold.
      // One that names what is asked for is a requirement set in bold, not such a heading.
      const divides = isMarkedHeading(line) && !ASKS.test(line) && lines[index + 1] !== undefined && !isMarkedHeading(lines[index + 1]!);
      if (!divides) blocks.at(-1)?.lines.push(withoutHeadingMark(line));
      continue;
    }
    if (heading === "field" && rest.trim() && hasBullet(lines[index + 1] ?? "")) continue;
    blocks.push({ kind: heading, name, lines: rest.trim() ? [rest.trim()] : [] });
  }
  return blocks;
}

/** What belongs to a list: page buttons, short facts and the signature below it do not. */
function itemsOf(lines: readonly string[]): string[] {
  const lastBullet = lines.map(hasBullet).lastIndexOf(true);
  const items: string[] = [];
  let closed = false;
  for (const [index, line] of lines.entries()) {
    const bullet = hasBullet(line);
    if (bullet) closed = false;
    if (closed) continue;
    if (isAside(line)) { closed = isPageButton(line) && items.length > 0; continue; }
    if (!bullet && /[:：]$/u.test(line) && hasBullet(lines[index + 1] ?? "")) continue;
    if (!bullet && lastBullet >= 0 && items.length > 0 && !ASKS.test(line)) {
      if (index > lastBullet) { closed = true; continue; }
      if (line.length <= LABEL_LENGTH) continue;
    }
    items.push(withoutBullet(line));
  }
  return items;
}

/** Buttons, questions of the page, copyright, a person, or nothing but pay, years and the like. */
function isAside(line: string): boolean {
  const text = withoutBullet(line);
  // The last day to apply is a fact of the posting, not something it asks of the applicant.
  if (/^(?:网申|投递|报名|申请)?截止(?:日期|时间)?\s*[:：](?=.{0,20}(?:\d|招满|长期|即止))|^(?:application deadline|apply by|closing date)\s*[:：](?=.{0,20}\d)/iu.test(text)) return true;
  if (isPageButton(text) || /[?？]$|^[（(]?(?:yes|no|是|否|required|必填)[)）]?$/iu.test(text) || /©|版权所有|ICP\s*备|all rights reserved/iu.test(text)) return true;
  const facts = factsOf(text);
  return (facts.length > 1 || namesPay(text)) && !withoutFacts(text).replace(/[^\p{L}\p{N}]/gu, "")
    || /^(?:\p{Script=Han}{1,3}(?:女士|先生|小姐)(?:\s|$)|HR(?:\s|[\p{Script=Han}]{0,4}$))/u.test(text);
}

function readHeading(marked: string): { heading?: PostingHeading; name: string; rest: string } {
  const line = withoutHeadingMark(marked);
  const mark = /[:：\t]/u.exec(line);
  const name = withoutBullet(mark ? line.slice(0, mark.index) : line);
  const heading = isMarkedHeading(marked) ? markedHeadingKind(name) : headingKind(name);
  return heading ? { heading, name, rest: mark ? line.slice(mark.index + 1) : "" } : { name, rest: line };
}
