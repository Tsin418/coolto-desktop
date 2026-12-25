/** Title, employer, place and pay at the top of a copied job page. Two candidates mean none. */
import { payInPosting } from "../../apply/posting-delivery.js";
import { employerNamedTwice, legalCompanyName, writesForSomebody } from "../posting-employer.js";
import { isNoEmployer, withoutCampaign } from "../not-a-name.js";
import { labelledCompany, titleOnLine } from "../posting-identity.js";
import { englishPlace } from "../posting-place-en.js";
import { signedEmployer } from "../posting-signature.js";
import {
  factsOf, headingKind, isPageButton, isRoleName, namesPay, withoutFacts, ZH_PLACES,
} from "../posting-vocabulary.js";
import { headLayout } from "./head-layouts.js";
import { companyBesideFacts, isCompanyFact } from "./company-card-facts.js";

export interface PastedNames {
  title: string;
  company: string;
  location: string;
  pay: string;
  titleAt: number | undefined;
}

/** The head of a job is right above its description. */
const HEAD_LINES = 25;
const FACTS_BELOW = 5;
const NEAR_TITLE = 6;
/** "150-200/天" beside an internship carries no sign of money. */
const BY_DAY = /^\d{2,4}\s*[-–~]\s*\d{2,4}\s*(?:元\s*)?[/／]\s*天$/u;
const RECRUITER = [/^(.{2,30}?)\s*·\s*(?:招聘者|招聘经理|招聘专员|HR.{0,6})$/iu, /^(?:HR|HRBP|招聘[^·]{0,6}|人事[^·]{0,6})\s*·\s*(.{2,30})$/iu];
const SITE = /^(?:boss ?直聘|猎聘(?:网)?|智联(?:招聘)?|前程无忧|51job|拉勾(?:招聘|网|首页)?|实习僧(?:首页)?|牛客(?:网)?|脉脉|看准网|58同城|linkedin|indeed|glassdoor)$/iu;
const NOT_A_NAME = /[。，！？!?：:>|｜]|女士$|先生$|活跃|在线|^(?:share|save|apply|follow|home|jobs?|me|messaging|notifications)$/iu;
const SITE_MENU = /^(?:加入我们|关于我们|联系我们|社会招聘|校园招聘|人才招聘|招聘|产品|解决方案|客户案例|careers?|about us)$/iu;
const CARD = /^(?:(?:公司|企业)(?:介绍|简介|信息|基本信息)|about the company)$/iu;
/** Below this a page introduces the people who hire, whose own titles are not the job. */
const HIRERS = /^(?:meet the (?:hiring )?team|job poster|职位发布者)$/iu;
const PERSON = /(?:女士|先生|小姐)$/u;
const LIST_MARK = /^(?:[-•·●*]|\d{1,2}\s*[、.．)）])/u;
const AGENCY = /人才|猎头|人力资源|劳务|recruit(?:ment|ing)\b|staffing/iu;
/** What may stand in the place of a name beside a city. */
const TERMS = /^(?:.{0,6}(?:全职|兼职|实习|校招|社招|类|岗|部)|(?:full|part)[- ]time|contract|hybrid|remote|on[- ]?site|engineering|product|design|sales|marketing|operations)$/iu;
const EMPLOYER_END = /(?:科技|网络|软件|信息|数据|智能|传媒|文化|教育|银行|证券|医疗|汽车|能源|集团|公司|Technologies|Labs?|Software|Systems|Inc\.?|Ltd\.?|LLC)$/u;

export function pastedNames(lines: readonly string[], start: number, end: number): PastedNames {
  const own = lines.slice(0, end);
  // A layout that is certain of the job's name comes before the guesses; a loose one after them.
  const layout = headLayout(own, start);
  const titled = (layout?.strong ? layout : titleIn(lines, start) ?? layout);
  const head = lines.slice(titled?.at ?? Math.max(0, start - HEAD_LINES), start);
  const title = titled?.title ?? "";
  const used = layout && titled === layout ? layout : undefined;
  const found = used?.company ?? besideTitle(lines, titled?.at) ?? (companyIn(lines, own, head, titled?.at, title)
    || signedBelow(lines) || signedEmployer(lines) || employerNamedTwice(own, title));
  // The page of an agency carries the agency's name; for whom it hires stays open.
  const company = found && !AGENCY.test(found) && !isNoEmployer(found) && !found.includes(title || found + " ") && !writesForSomebody(own) ? withoutCampaign(found) : "";
  return { title, titleAt: titled?.at, company, location: used?.location ?? placeIn(head), pay: payIn(head, own.slice(start)) };
}

/** "高级前端开发工程师 25-40K·15薪" and "Data Engineer- job post" without what is not the title. */
function roleOnLine(line: string): string | undefined {
  if (line.length > 100 || line.includes(">") || isPageButton(line) || RECRUITER.some((pattern) => pattern.test(line))) return undefined;
  const text = line.replace(/\s*-\s*job post$/iu, "");
  // A label is not part of the title; a numbered line is one of several openings.
  if (/^(?:position|job title|(?:岗位|职位)名称)\s*[:：]/iu.test(text)) return titleOnLine(text);
  if (/^\d{1,2}\s*[.、．)）](?!\d)/u.test(text)) return undefined;
  const bare = withoutFacts(text) && text.includes(withoutFacts(text)) ? withoutFacts(text) : text;
  return isRoleName(bare) ? bare : titleOnLine(text);
}

function titleIn(lines: readonly string[], start: number): { title: string; at: number } | undefined {
  const from = Math.max(0, start - HEAD_LINES);
  const hirers = lines.findIndex((line, index) => index >= from && index < start && HIRERS.test(line));
  const found = lines.slice(from, hirers < 0 ? start : hirers).flatMap((line, index) => {
    const at = from + index;
    const before = lines[at - 1] ?? "";
    const title = PERSON.test(before) || headingKind(before) === "field" ? undefined : roleOnLine(line);
    return title ? [{ title, at }] : [];
  });
  // A list beside the chosen job stands above it, so of several titles the last one is the job's:
  // first one that says its pay, then one with a place or years right below.
  const near = (at: number, count: number) => lines.slice(at, Math.min(at + count, start));
  const facts = (line: string) => factsOf(line).length > 0 || Boolean(placeOnLine(line));
  const backwards = [...found].reverse();
  const described = backwards.find(({ at }) => near(at, 3).some(namesPay))
    ?? backwards.find(({ at }) => near(at, 3).some(facts))
    ?? found.find(({ at }) => near(at, 1 + FACTS_BELOW).some(facts));
  if (described) return described;
  if (new Set(found.map(({ title }) => title)).size === 1) return found[0];
  if (found.length) return undefined;
  // A role the words do not give away still stands right above what it pays.
  const pay = lines.findIndex((line, index) => index > from && index < start && namesPay(line) && !withoutFacts(line));
  const at = placeOnLine(lines[pay - 1] ?? "") ? pay - 2 : pay - 1;
  const above = at >= from ? lines[at] : undefined;
  return above && above.length <= 30 && !isPageButton(above) && !NOT_A_NAME.test(above) && !headingKind(above)
    && !placeOnLine(above) ? { title: above, at } : undefined;
}

function placeOnLine(line: string): string | undefined {
  if (line.length > 80 || /[。！？]|有限(?:责任)?公司$/u.test(line)) return undefined;
  return ZH_PLACES.exec(line)?.[0] ?? englishPlace(line) ?? /^(?:全国)?远程(?:办公)?$/u.exec(line)?.[0];
}

function placeIn(head: readonly string[]): string {
  return head.map(placeOnLine).find(Boolean) ?? "";
}

/** The pay at the top is this job's; further down only what is labelled as pay counts. */
function payIn(head: readonly string[], below: readonly string[]): string {
  const byDay = head.find((line) => BY_DAY.test(line));
  return byDay ?? payInPosting(head.join("\n"))
    ?? payInPosting(below.filter((line) => /薪|待遇|工资|\b(?:pay|salary|compensation)\b/iu.test(line)).join("\n")) ?? "";
}

function isName(value: string): boolean {
  return value.length >= 2 && value.length <= 40 && !isNoEmployer(value) && !LIST_MARK.test(value) && /\p{L}/u.test(value) && !NOT_A_NAME.test(value) && !SITE.test(value)
    && !SITE_MENU.test(value) && !isPageButton(value) && !isCompanyFact(value) && !headingKind(value) && !isRoleName(value) && factsOf(value).length === 0
    && ZH_PLACES.exec(value)?.[0] !== value && !englishPlace(value);
}

/** "Mapleleaf Insurance · Vancouver, BC · 2 weeks ago" right below the title. */
function besideTitle(lines: readonly string[], titleAt: number | undefined): string | undefined {
  const [name = "", place = ""] = titleAt === undefined ? [] : (lines[titleAt + 1] ?? "").split(/\s+·\s+/u);
  return place && placeOnLine(place) && isName(name) && !TERMS.test(name) ? name : undefined;
}

/** The signs a page gives, strongest first. */
function companyIn(
  all: readonly string[], own: readonly string[], head: readonly string[], titleAt: number | undefined, title: string,
): string {
  const recruiter = own.flatMap((line) => RECRUITER.flatMap((pattern) => pattern.exec(line)?.[1]?.trim() ?? [])).find(isName);
  if (recruiter) return recruiter;
  const registered = [...new Set(head.flatMap(legalCompanyName))];
  if (registered.length === 1) return registered[0]!;
  return repeatedNearTitle(all, titleAt, title) ?? labelledCompany(own.join("\n"))
    ?? inCompanyCard(all)
    ?? companyBesideFacts(all, (value) => isName(value) && value !== title) ?? "";
}

/**
 * A short name beside the title that the page says again is the employer's. The box
 * about the company may stand below the other jobs, so the whole page is looked through.
 */
function repeatedNearTitle(all: readonly string[], titleAt: number | undefined, title: string): string | undefined {
  if (titleAt === undefined) return undefined;
  const near = all.slice(Math.max(0, titleAt - NEAR_TITLE), titleAt + NEAR_TITLE)
    .map((line) => line.replace(/\s+logo$/iu, "")).filter((line) => line !== title && isName(line));
  // Two letters are more often a tag of the job ("Go") than a name.
  const found = [...new Set(near)].filter((name) => name.length > 2 && all.filter((line) => line.includes(name)).length > 1);
  const beside = found.filter((name) => [all[titleAt - 1], all[titleAt + 1]].includes(name));
  return found.length === 1 ? found[0] : beside.length === 1 ? beside[0] : undefined;
}

/** The box about the company: its first line is the name. */
function inCompanyCard(own: readonly string[]): string | undefined {
  const site = own.findIndex((line) => line === "公司主页");
  if (site > 0) {
    const card = own.slice(Math.max(0, site - 4), site).find((line) => isName(line));
    if (card) return card;
  }
  const names = own.flatMap((line, at) => {
    const next = CARD.test(line) ? own[at + 1] : undefined;
    return next && isName(next) && (legalCompanyName(next).length > 0 || EMPLOYER_END.test(next)) ? [next] : [];
  });
  return new Set(names).size === 1 ? names[0] : undefined;
}

/** A company site signs its footer; the short name in its menu says that this is its own site. */
function signedBelow(own: readonly string[]): string | undefined {
  const signed = /(?:©|版权所有)[\s\d\-–]*([\p{Script=Han}（）()]{4,40}有限(?:责任)?公司)/u.exec(own.join("\n"))?.[1]
    ?? own.flatMap((line) => /©/u.test(line) ? /([\p{Script=Han}（）()]{4,40}有限(?:责任)?公司)/u.exec(line)?.[1] ?? [] : [])[0];
  return signed && own.slice(0, 10).some((line) => isName(line) && line.length >= 4 && signed.includes(line)) ? signed : undefined;
}
