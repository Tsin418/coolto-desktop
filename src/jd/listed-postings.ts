/**
 * A text that only lists openings, as recruiting articles, chat groups and tables do: a name each,
 * sometimes a line or two below, and no requirements that could tell them apart.
 */
import { MAX_POSTINGS } from "./message-layout.js";
import { entryEmployer } from "./posting-employer.js";
import { ASKED, hasBullet, withoutBullet } from "./posting-lines.js";
import { isRoleName, withoutFacts, ZH_PLACES } from "./posting-vocabulary.js";
import { hasRequirementSections } from "./requirement-lines.js";
import { sharedOf, type PostingPart } from "./several-postings.js";

const HEADING = /^[\s【\[📢🔥✨]*(?:[一二三四五六七八九十]{1,3}、\s*)?(?:本次|现)?(?:招聘|在招|开放|招募|热招|实习|校招)(?:的)?(?:岗位|职位)(?:如下|列表|包括|有)?\s*[】\]]?\s*[:：]?\s*|^(?:open (?:roles|positions)|we(?:'re| are) hiring)\s*[:：]\s*/iu;
/** How to apply, which holds for every job of the list. */
const APPLY = /投递|简历|邮箱|邮件|网申|链接|截止|内推码|联系|报名|扫码|https?:|[\w.+-]+@[\w-]+\.\w+|\bapply\b|\bdeadline\b/iu;
/** A line that announces openings without the word for "positions": "【内推】热招实习". */
const ANNOUNCE = /(?:热招|在招|招聘|招募|内推)(?:中|以下)?(?:的)?(?:岗位|职位|实习生?)?(?:如下|列表|汇总|合集)?\s*[】\]]?\s*[:：]?$/u;
/** What a line of an opening says beside its name; a ladder of ranks or a list of colleagues has none. */
const OWN_FACT = /远程|\bremote\b|\d\s*(?:[Kk万元人名]|[-–~]\s*\d|[/／]\s*天)/iu;
const PLACE_LINE = /^\s*(?:工作|上班|办公)?(?:地点|地址|城市)\s*[:：]/u;
const COMPANY_LINE = /^\s*(?:公司|企业)(?:名称|全称)?\s*[:：]/u;
const SHARED_LENGTH = 600;
const NAME_LENGTH = 40;
/** A name is tried word by word; a longer line would hold the window still. */
const LINE_LENGTH = 400;

interface Entry { at: number; title: string; place: string | undefined; employer: string | undefined; facts: boolean }

export function listedPostings(lines: readonly string[]): PostingPart[] {
  const table = tableRows(lines);
  if (table.length) return table;
  const heading = lines.findIndex((line) => HEADING.test(line.trim()));
  const inline = heading < 0 ? [] : namedInLine(lines[heading]!);
  // Each keeps the whole notice but names itself only: two saved jobs must not have one text.
  if (inline.length > 1) return distinct(inline.map((title) => ({ title, text: lines.map((line, at) => at === heading ? `招聘岗位：${title}` : line).join("\n").trim() })));
  // Without a heading of a list, a posting with requirements is one job, whatever roles it mentions.
  if (heading < 0 && lines.some((line) => hasRequirementSections(line))) return [];
  // Lines below a heading of requirements are what a job asks for, not more jobs.
  const sections = lines.findIndex((line, at) => at > heading && hasRequirementSections(line));
  const found = lines.slice(0, sections < 0 ? lines.length : sections).flatMap((line, at) => {
    if (heading >= 0 ? at <= heading : !hasBullet(line)) return [];
    return entryOf(line, at) ?? [];
  });
  const announced = heading >= 0 || lines.slice(0, found[0]?.at ?? 0).some((line) => ANNOUNCE.test(line.trim()));
  const entries = announced || found.filter(({ facts }) => facts).length > 1 ? found : [];
  if (new Set(entries.map(({ title, employer }) => `${employer ?? ""}|${title}`)).size < 2) return [];
  return distinct(partsOf(lines, entries, heading));
}

function partsOf(lines: readonly string[], entries: readonly Entry[], heading: number): PostingPart[] {
  const first = entries[0]!.at;
  const last = entries.at(-1)!.at;
  const closing = lines.findIndex((line, at) => at > last && APPLY.test(line));
  const end = closing < 0 ? lines.length : closing;
  const above = lines.slice(0, heading < 0 ? first : heading).join("\n").trim();
  const shared = above.length <= SHARED_LENGTH ? sharedOf(above) : "";
  const below = lines.slice(end).join("\n").trim();
  return entries.map(({ at, title, place, employer }, index) => {
    const own = lines.slice(at, entries[index + 1]?.at ?? end).join("\n").trim();
    // What this line says about itself wins over what stands above the list.
    const common = shared.split("\n")
      .filter((line) => !(place && PLACE_LINE.test(line)) && !(employer && COMPANY_LINE.test(line))).join("\n").trim();
    const stated = [employer ? `公司：${employer}` : "", place ? `工作地点：${place}` : ""].filter(Boolean).join("\n");
    return { title, text: [common, stated, own, below].filter(Boolean).join("\n\n") };
  });
}

/** "一、行业研究实习生（上海，2人）" and "2. 内容运营实习生 北京 200/天". */
function entryOf(line: string, at: number): Entry | undefined {
  if (line.length > LINE_LENGTH) return undefined;
  const text = withoutBullet(line).replace(/^(?:岗位|职位)[一二三四五六七八九十\d]*\s*[:：、]\s*/u, "").replace(/^[【\[]([^】\]]+)[】\]]/u, "$1 ");
  const [head = "", aside = ""] = /^([^（(：:|｜\t]+)(?:[（(]([^）)]*)[）)])?/u.exec(text)?.slice(1) ?? [];
  const beside = entryEmployer(head.trim());
  const name = nameIn(beside?.role ?? head);
  if (!name || ASKED.test(name)) return undefined;
  const own = entryEmployer(name);
  const title = own?.role ?? name;
  const inBrackets = ZH_PLACES.exec(aside)?.[0] ?? /远程/u.exec(aside)?.[0];
  const rest = text.slice(text.indexOf(title) + title.length);
  const place = inBrackets ?? ZH_PLACES.exec(rest)?.[0] ?? /远程/u.exec(rest)?.[0];
  // What the brackets say about the job itself stays part of its name.
  const marked = aside && !inBrackets && !/\d\s*[人名]/u.test(aside) ? `${title}（${aside}）` : title;
  const facts = Boolean(place) || ZH_PLACES.test(aside) || OWN_FACT.test(text);
  return { at, title: marked, place, employer: beside?.employer ?? own?.employer, facts };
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
  const names = rest.split(/[、，,；;｜|]|\s{2,}/u).map((part) => part.replace(/(?:等|若干).{0,6}$/u, "").trim()).filter(Boolean);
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
  return parts.filter((part, at) => parts.findIndex((other) => other.title === part.title && other.text === part.text) === at).slice(0, MAX_POSTINGS);
}
