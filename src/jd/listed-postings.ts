/**
 * A text that only lists openings, as recruiting articles, chat groups and tables do: a name each,
 * sometimes a line or two below, and no requirements that could tell them apart.
 */
import { hasBullet, withoutBullet } from "./posting-lines.js";
import { isRoleName, withoutFacts, ZH_PLACES } from "./posting-vocabulary.js";
import { hasRequirementSections } from "./requirement-lines.js";
import type { PostingPart } from "./several-postings.js";

const HEADING = /^[\s【\[📢🔥✨]*(?:本次|现)?(?:招聘|在招|开放|招募|热招|实习|校招)(?:的)?(?:岗位|职位)(?:如下|列表|包括|有)?\s*[】\]]?\s*[:：]?\s*|^(?:open (?:roles|positions)|we(?:'re| are) hiring)\s*[:：]\s*/iu;
/** How to apply, which holds for every job of the list. */
const APPLY = /投递|简历|邮箱|邮件|网申|链接|截止|内推码|联系|报名|扫码|https?:|[\w.+-]+@[\w-]+\.\w+|\bapply\b|\bdeadline\b/iu;
const SHARED_LENGTH = 600;
const NAME_LENGTH = 40;

interface Entry { at: number; title: string; place: string | undefined }

export function listedPostings(lines: readonly string[]): PostingPart[] {
  const table = tableRows(lines);
  if (table.length) return table;
  const heading = lines.findIndex((line) => HEADING.test(line.trim()));
  const inline = heading < 0 ? [] : namedInLine(lines[heading]!);
  // Each keeps the whole notice but names itself only: two saved jobs must not have one text.
  if (inline.length > 1) return distinct(inline.map((title) => ({ title, text: lines.map((line, at) => at === heading ? `招聘岗位：${title}` : line).join("\n").trim() })));
  // Without a heading of a list, a posting with requirements is one job, whatever roles it mentions.
  if (heading < 0 && lines.some((line) => hasRequirementSections(line))) return [];
  const entries = lines.flatMap((line, at) => {
    if (heading >= 0 ? at <= heading : !hasBullet(line)) return [];
    return entryOf(line, at) ?? [];
  });
  if (new Set(entries.map(({ title }) => title)).size < 2) return [];
  return distinct(partsOf(lines, entries, heading));
}

function partsOf(lines: readonly string[], entries: readonly Entry[], heading: number): PostingPart[] {
  const first = entries[0]!.at;
  const last = entries.at(-1)!.at;
  const closing = lines.findIndex((line, at) => at > last && APPLY.test(line));
  const end = closing < 0 ? lines.length : closing;
  const above = lines.slice(0, heading < 0 ? first : heading).join("\n").trim();
  const shared = above.length <= SHARED_LENGTH ? above : "";
  const below = lines.slice(end).join("\n").trim();
  return entries.map(({ at, title, place }, index) => {
    const own = lines.slice(at, entries[index + 1]?.at ?? end).join("\n").trim();
    return { title, text: [shared, place ? `工作地点：${place}` : "", own, below].filter(Boolean).join("\n\n") };
  });
}

/** "一、行业研究实习生（上海，2人）" and "2. 内容运营实习生 北京 200/天". */
function entryOf(line: string, at: number): Entry | undefined {
  const text = withoutBullet(line).replace(/^(?:岗位|职位)[一二三四五六七八九十\d]*\s*[:：、]\s*/u, "").replace(/^[【\[]([^】\]]+)[】\]]/u, "$1 ");
  const [head = "", aside = ""] = /^([^（(：:|｜\t]+)(?:[（(]([^）)]*)[）)])?/u.exec(text)?.slice(1) ?? [];
  const title = nameIn(head);
  if (!title) return undefined;
  const place = ZH_PLACES.exec(aside)?.[0] ?? /远程/u.exec(aside)?.[0];
  // What the brackets say about the job itself stays part of its name.
  const marked = aside && !place && !/\d\s*[人名]/u.test(aside) ? `${title}（${aside}）` : title;
  return { at, title: marked, place };
}

/** The role at the start of a line of short facts. */
function nameIn(head: string): string | undefined {
  const words = head.trim().split(/\s+/u);
  for (let count = words.length; count > 0; count -= 1) {
    const name = withoutFacts(words.slice(0, count).join(" "));
    if (name.length <= NAME_LENGTH && isRoleName(name) && !/^(?:负责|协助|参与|熟悉|具备|担任|对接|支持)/u.test(name)) return name;
  }
  return undefined;
}

/** "招聘岗位：产品经理、运营专员、前端开发工程师" */
function namedInLine(line: string): string[] {
  const rest = line.trim().replace(HEADING, "");
  const names = rest.split(/[、，,；;/｜|]|\s{2,}/u).map((part) => part.replace(/(?:等|若干).{0,6}$/u, "").trim()).filter(Boolean);
  return names.length > 1 && names.every((name) => name.length <= NAME_LENGTH && isRoleName(name)) ? names : [];
}

/** A table copied from a sheet or a page: a row of headings and one job in each row below. */
function tableRows(lines: readonly string[]): PostingPart[] {
  const at = lines.findIndex((line) => line.split("\t").length > 1 && /(?:^|\t)(?:招聘)?(?:岗位|职位)(?:名称)?(?:\t|$)/u.test(line));
  if (at < 0) return [];
  const names = lines[at]!.split("\t").map((cell) => cell.trim());
  const title = names.findIndex((name) => /^(?:招聘)?(?:岗位|职位)(?:名称)?$/u.test(name));
  const rows = lines.slice(at + 1).map((line) => line.split("\t").map((cell) => cell.trim()))
    .filter((cells) => cells.length === names.length && cells[title]);
  if (rows.length < 2) return [];
  return rows.map((cells) => ({
    title: cells[title]!,
    // Each value under its own heading, so that company and place are read like labelled ones.
    text: names.map((name, column) => cells[column] ? `${name === "地点" ? "工作地点" : name}：${cells[column]}` : "").filter(Boolean).join("\n"),
  }));
}

function distinct(parts: PostingPart[]): PostingPart[] {
  return parts.filter((part, at) => parts.findIndex((other) => other.title === part.title && other.text === part.text) === at).slice(0, 30);
}
