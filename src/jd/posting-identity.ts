/**
 * Title, company and place of a pasted job. Only what the text states clearly is taken; with two
 * candidates, or a name that could be anything, the field stays empty for the user to fill in.
 */
import {
  employerBesideTitle, employerNamedTwice, employerSpokenOf, headlineEmployer, joinedEmployer, legalCompanyName, splitHiring, writesForSomebody,
} from "./posting-employer.js";
import { isEmployerName } from "./employer-words.js";
import { readShortLine, SKILL, type ShortLine } from "./posting-short-line.js";
import { isNoEmployer, isNoPlace } from "./not-a-name.js";
import { signedEmployer } from "./posting-signature.js";
import { hasBullet, postingLines, withoutBullet } from "./posting-lines.js";
import { englishPlace } from "./posting-place-en.js";
import {
  factsOf, headingKind, isPageButton, isRoleName, withoutFacts, ZH_BASE_PLACE, ZH_PLACES,
} from "./posting-vocabulary.js";

export interface JdTextHints {
  title?: string;
  company?: string;
  location?: string;
  sourceUrl?: string;
}

const HEAD_LINES = 24;
/** Below these, a dash or a bar divides facts, not the title from its employer. */
const TITLE_LINES = 3;
const TITLE = "(?:招聘|应聘)?(?:职位|岗位)(?:名称)?|job title|position|role|title";
const COMPANY = "(?:所属)?(?:公司|企业)(?:名称|全称)?|招聘(?:单位|公司)|用人单位|company(?: name)?|employer";
const PLACE = "(?:工作|上班|办公)(?:地点|地址|城市)|地点|城市|地址|(?:work |job |office )?location|place of work|workplace";
/** These name their value even without a colon: beside them, or on the next line. */
const FULL_TITLE = "(?:职位|岗位)名称|job title";
const FULL_COMPANY = "(?:公司|企业)(?:名称|全称)|company name";
const FULL_PLACE = "(?:工作|上班|办公)(?:地点|地址|城市)|(?:work |job )?location";
const RECRUITING = /^(?:[【\[（(]?(?:急招|急聘|诚聘|诚招|招聘|直招|热招|内推|社招|校招|高薪(?:诚)?聘|re|fwd?|subject|主题|转发)[】\]）)]?[|｜:：\s!！]*)+/iu;
/** A name that ends as employers' names do; "朋友公司" or "我们团队" do not. */
const EMPLOYER_NAME = /^(?!.*(?:某|我们|朋友|客户))[\p{Script=Han}A-Za-z]{0,14}(?:科技|网络|软件|信息|智能|传媒|文化|教育|银行|证券|保险|基金|资本|医疗|汽车|能源|集团)$/u;
const COLUMN = /^(?:学历|专业|任职|岗位|职位|招聘|年龄)(?:要求|人数|名称|类别|性质)$/u;
const HEADCOUNT = /\s*(?:[一二两三四五六七八九十\d]+|若干)\s*[名人]$/u;

/** The employer a text names under a label, as the company box beside a posting does. */
export function labelledCompany(text: string): string | undefined {
  const named = labelled(postingLines(text), COMPANY, FULL_COMPANY).filter((value) => value.length <= 60 && !isPageButton(value));
  return named.length === 1 ? named[0] : undefined;
}

export function readJdTextHints(rawText: string): JdTextHints {
  const lines = postingLines(rawText);
  const head = headOf(lines);
  const short = shortLineOf(head);
  const titles = titlesOf(lines, head);
  // "飞鸟云 资深后端开发" read as one title holds the employer too.
  const whole = titles.length === 1 ? titles[0]! : undefined;
  const only = short && (!titles.length || whole?.includes(short.role)) ? short.role : whole;
  const stated = companyOf(lines, head, only) ?? short?.employer;
  const joined = stated || !only ? undefined : joinedEmployer(only);
  const spoken = stated || joined || !only ? undefined : employerSpokenOf(only, lines);
  const title = joined?.role ?? spoken?.role ?? only;
  const found = stated ?? spoken?.employer ?? joined?.employer ?? (writesForSomebody(lines) ? undefined : signedEmployer(lines) ?? loneName(head));
  // A page's own words can stand where a name would.
  const company = found && !isNoEmployer(found) && !(title && found.includes(title)) ? found : undefined;
  const place = placeOf(lines, head) ?? short?.place;
  const location = place && !isNoPlace(place) ? place : undefined;
  const sourceUrl = /https?:\/\/[^\s<>"'，。；）)】]+/iu.exec(rawText)?.[0];
  return {
    ...(title ? { title } : {}), ...(company ? { company } : {}),
    ...(location ? { location } : {}), ...(sourceUrl ? { sourceUrl } : {}),
  };
}

/** The line near the top that names the job in passing, when there is exactly one. */
function shortLineOf(head: readonly string[]): ShortLine | undefined {
  const found = head.slice(0, TITLE_LINES + 1).flatMap((line) => {
    const read = readShortLine(line);
    return read && (read.employer || read.place || read.pay) ? [read] : [];
  });
  return found.length === 1 ? found[0] : undefined;
}

/** A company's name alone on a line near the top. */
function loneName(head: readonly string[]): string | undefined {
  // Registered names that did not settle it are left to the user.
  if (head.some((line) => legalCompanyName(line).length > 0)) return undefined;
  const found = head.slice(0, TITLE_LINES + 2).flatMap((line) => {
    // "飞鸟云科技 | 深圳" and "微光科技 上海 50-65K" say nothing else either.
    const name = withoutFacts(line.replace(/^[【\[](.+)[】\]]$/u, "$1"));
    return (EMPLOYER_NAME.test(name) || isEmployerName(name)) && !isRoleName(name) && !/^(?:金融|信息|消费|企业|硬)?科技$/u.test(name) ? [name] : [];
  });
  return found.length === 1 ? found[0] : undefined;
}

/** What stands above the description: that is where a posting names itself. */
function headOf(lines: readonly string[]): string[] {
  const kindOf = (line: string) => headingKind(withoutBullet(line.split(/[:：\t]/u)[0]!));
  // "职位详情" above the name of the job heads the page: the description starts further down.
  const titled = kindOf(lines[0] ?? "") === "container" && lines.slice(1, 6).some((line) => isRoleName(line));
  const end = lines.findIndex((line, at) => {
    const kind = kindOf(line);
    return kind !== undefined && kind !== "field" && !(titled && at === 0);
  });
  return lines.slice(titled ? 1 : 0, end < 0 ? HEAD_LINES : Math.min(end, HEAD_LINES))
    .filter((line) => line.length <= 160 && !isPageButton(line));
}

function titlesOf(lines: readonly string[], head: readonly string[]): string[] {
  // Under "职位名称" of a table stands the next column's heading, not a job.
  const named = labelled(lines, TITLE, FULL_TITLE).filter((value) => value.length <= 100 && !/[。！？!?]|\.$/u.test(value) && !COLUMN.test(value));
  if (named.length) return named;
  // A numbered role is one of several openings, not the title of this one.
  const found = head.flatMap((line, index) => hasBullet(line) && listsRoles(lines) ? [] : rolesIn(line).filter((role) => !SKILL.test(role)).map((role) => ({
    role, facts: [line, head[index + 1] ?? ""].some((near) => factsOf(near).length > 0 || Boolean(placeIn(near))),
  })));
  const all = [...new Set(found.map(({ role }) => role))];
  if (all.length < 2) return all;
  const placed = [...new Set(found.filter(({ facts }) => facts).map(({ role }) => role))];
  return placed.length === 1 ? placed : all;
}

function listsRoles(lines: readonly string[]): boolean {
  return lines.filter((line) => hasBullet(line) && rolesIn(line).length > 0).length > 1;
}

/** The job a line names, by a label or by nothing but its title. */
export function titleOnLine(line: string): string | undefined {
  if (!line.trim() || line.length > 120) return undefined;
  // "Role Responsibilities: What you'll do" heads a part; it labels no title.
  if (/^\s*(?:role|position|job) (?:responsibilities|requirements)\s*[:：]/iu.test(line)) return undefined;
  const text = line.replace(/^\s*#{1,6} +/u, "").replace(/\*\*/gu, "")
    .replace(/^\s*[【\[（(]?(?:岗位|职位|job|position|role) ?[一二三四五六七八九十\d]{1,3}[】\]）)]?\s*[、.．:：]?\s*/iu, "").trim();
  const [named] = labelled([text], TITLE, undefined);
  if (named) return named.length <= 60 && !/[。！？!?，,]/u.test(named) ? named.replace(HEADCOUNT, "").trim() : undefined;
  const roles = rolesIn(text);
  return roles.length === 1 ? roles[0] : undefined;
}

function rolesIn(line: string): string[] {
  const text = withoutBullet(line).replace(RECRUITING, "");
  const hiring = splitHiring(text);
  if (hiring) return isRoleName(hiring.role) ? [hiring.role] : [];
  const beside = employerBesideTitle(text);
  if (beside) return [beside.role];
  // "【后端开发工程师】星河科技" names the job first and the company behind it.
  const marked = /^【([^】]{2,60})】/u.exec(text)?.[1]?.trim();
  if (marked && isRoleName(marked)) return [marked];
  // A long row of bars is a menu of categories.
  if (/女士|先生|\bHR\b|·\s*招聘/u.test(text) || text.split(/[|｜]/u).length >= 5) return [];
  return text.split(/[|｜]/u).map((part) => {
    const role = withoutFacts(part);
    // A title is copied as it stands: "(12-month contract)" inside it is part of it.
    return (part.includes(role) ? role : part).replace(RECRUITING, "").replace(HEADCOUNT, "").trim();
  }).filter(isRoleName);
}

function companyOf(lines: readonly string[], head: readonly string[], title: string | undefined): string | undefined {
  const only = (values: readonly string[]) => new Set(values).size === 1 ? values[0] : undefined;
  const named = labelled(lines, COMPANY, FULL_COMPANY)
    .filter((value) => value.length <= 60 && !/[。！？，；!?;]|^(?:我们|是|一家)|\b(?:is|are|we)\b/u.test(value) && !isPageButton(value));
  if (named.length) return only(named);
  if (writesForSomebody(lines)) return undefined;
  const legal = lines.flatMap(legalCompanyName);
  if (legal.length) return only(legal);
  const beside = head.slice(0, TITLE_LINES).flatMap((line) => employerBesideTitle(withoutBullet(line).replace(RECRUITING, ""))?.employer ?? []);
  if (beside.length) return only(beside);
  const hiring = title ? head.slice(0, TITLE_LINES).flatMap((line) => {
    const said = splitHiring(withoutBullet(line).replace(RECRUITING, ""));
    return said?.role === title && said.employer.length >= 2 && EMPLOYER_NAME.test(said.employer) ? [said.employer] : [];
  }) : [];
  if (hiring.length) return only(hiring);
  return employerNamedTwice(lines, title) ?? headlineEmployer(lines[0] ?? "");
}

function placeOf(lines: readonly string[], head: readonly string[]): string | undefined {
  const short = (value: string) => value.length <= 80 && !/[。！？!?]/u.test(value) && withoutFacts(`${value} |`) !== "" || Boolean(placeIn(value)) || /^(?:远程|remote)$/iu.test(value);
  const beside = labelled(head, PLACE, undefined).filter(short)[0];
  if (beside) return beside;
  const pinned = head.map((line) => /^\s*📍\s*(.{2,40})$/u.exec(line)?.[1]?.trim()).find(Boolean);
  if (pinned) return pinned;
  const [named, ...others] = head.flatMap((line) => placeIn(line) ?? []);
  if (named) return others.every((other) => other.slice(0, 2) === named.slice(0, 2)) ? named : undefined;
  const based = lines.map((line) => ZH_BASE_PLACE.exec(line)?.[1]).find(Boolean);
  return based ?? labelled(lines, PLACE, FULL_PLACE).filter((value) => short(value) && !isPageButton(value))[0];
}

/** A place in a line of short facts, never one inside a sentence. */
function placeIn(line: string): string | undefined {
  // "量子跃迁（北京）科技有限公司" is where a company is registered, not where the job is.
  if (line.length > 80 || /[。！？；，]/u.test(line) || /有限(?:责任)?公司$/u.test(line)) return undefined;
  return ZH_PLACES.exec(line)?.[0] ?? englishPlace(line);
}

/** Values a posting labels itself: "公司：…", a table row, or the label above its value. */
function labelled(lines: readonly string[], names: string, full: string | undefined): string[] {
  const mark = "[\\s#*【\\[]*";
  const inline = new RegExp(`^${mark}(?:${names})(?:\\s*[/|]?\\s*[A-Za-z][A-Za-z ]{2,20})?[\\]】*]*\\s*[:：]\\s*(.{1,120}?)\\s*$`, "iu");
  const cell = new RegExp(`^${mark}(?:${names})\\t+([^\\t]{1,120})$`, "iu");
  const alone = full ? new RegExp(`^(?:${full})$`, "iu") : undefined;
  const beside = full ? new RegExp(`^(?:${full})\\s+(\\p{Script=Han}.{1,60})$`, "iu") : undefined;
  const values = lines.flatMap((line, index) => {
    const text = withoutBullet(line);
    const row = tableValue(line, lines[index + 1], names);
    const value = row ?? inline.exec(text)?.[1] ?? cell.exec(line)?.[1] ?? beside?.exec(text)?.[1]
      ?? (alone?.test(text) ? lines[index + 1] : undefined);
    const clean = value?.split(/\s+\S{1,8}[:：]/u)[0]!.replace(/[*】\]]+$/u, "").trim();
    return clean ? [clean] : [];
  });
  return [...new Set(values)];
}

const TABLE_LABEL = /(?:名称|岗位|职位|公司|单位|地点|城市|日期|人数|部门|学历|性质|类别|薪[资酬]|待遇|经验|时间|对象|编号|年限)$/u;

/** A table with its headings in the first row and one job below it, or with label and value side by side. */
function tableValue(line: string, next: string | undefined, names: string): string | undefined {
  const cells = line.split("\t").map((cell) => cell.trim());
  const values = next?.split("\t").map((cell) => cell.trim()) ?? [];
  if (cells.length < 3) return undefined;
  const at = cells.findIndex((cell) => new RegExp(`^(?:${names})$`, "iu").test(cell));
  if (at < 0) return undefined;
  const isLabel = (cell: string | undefined) => cell !== undefined && cell.length <= 10 && TABLE_LABEL.test(cell);
  const pairs = cells.length % 2 === 0 && at % 2 === 0 && !isLabel(cells[at + 1])
    && (cells.length !== values.length || isLabel(values[at]));
  if (pairs) return cells[at + 1];
  return cells.length === values.length ? values[at] : undefined;
}
