/**
 * Title, employer and place of the job on a page. What the page shows comes before what it says in
 * hidden fields; the employer needs two independent signs, because the site is often a job board.
 */
import type { HtmlPage } from "../../net/html-page.js";
import { splitHiring, writesForSomebody } from "../posting-employer.js";
import { isNoEmployer, isNoPlace, isSiteSection, withoutCampaign } from "../not-a-name.js";
import { labelledCompany, readJdTextHints } from "../posting-identity.js";
import { NOT_THE_EMPLOYER } from "../posting-signature.js";
import { englishPlace } from "../posting-place-en.js";
import { headingKind, isPageButton, isRoleName, withoutFacts, ZH_PLACES } from "../posting-vocabulary.js";
import { headLayout } from "./head-layouts.js";
import { systemNames } from "./system-titles.js";
import { stated, type StructuredPosting } from "./page-structured.js";

export interface PageNames { title?: string; company?: string; location?: string }

/** Names of sections and sites, never of one job. */
const SECTION = /^(?:(?:our |all |current |open |available |latest )*(?:careers?|jobs?|vacanc(?:y|ies)|openings?|positions?|roles?|opportunit(?:y|ies)|job (?:details?|search|openings?|description))(?: at .*)?|(?:join|work with|about) (?:us|our team)|we(?:'|’)re hiring.*|(?:社会|校园|实习生?|人才|全部|在招|热招)*(?:招聘|职位|岗位)(?:详情|信息|列表|官网|中心|搜索)?|加入我们|诚聘英才|招贤纳士|人才招聘|职位列表|home|search results?)$/iu;
const SITE_WORDS = /(?:官方|正在|诚)?(?:社会|校园|人才)?招聘(?:官网|网站|平台|中心|信息|主页)?$|(?:招聘)?官(?:方)?网(?:站)?$|^(?:加入|关于)|(?:'s|’s)? (?:careers?|jobs?|hiring|recruitment|vacancies)(?: (?:page|site|portal))?$|^(?:careers?|jobs?|working|work) (?:at|with) |(?: company)? logo$|^at /giu;

export function squeeze(value: string): string {
  return value.normalize("NFKC").replace(/[\s\p{P}\p{S}]+/gu, "").toLowerCase();
}

/** Hidden data that names another job than the page shows is a left-over of a template. */
export function believed(page: HtmlPage, posting: StructuredPosting): boolean {
  if (!posting.title) return Boolean(posting.description);
  const shown = squeeze([page.title, page.meta["og:title"] ?? "", ...page.headings, page.text].join("\n"));
  return !page.headings.length || page.text.length < 200 || shown.includes(squeeze(posting.title));
}

export function pageNames(page: HtmlPage, adText: string, url: URL, posting: StructuredPosting | undefined): PageNames {
  const hints = readJdTextHints(adText);
  const lines = adText.split("\n");
  const layout = headLayout(lines);
  const system = systemNames(url, page.title, page.headings);
  const sure = layout?.strong ? layout : undefined;
  const read = posting?.title ?? system.title ?? sure?.title ?? titleOf(page, url, posting, hints.title) ?? layout?.title;
  const title = read && !isSiteSection(read) ? read : undefined;
  // A recruiting site of an agency carries the agency's name.
  const owner = writesForSomebody(lines) ? undefined : system.company ?? sure?.company;
  const found = owner ?? companyOf(page, adText, url, posting, title);
  const company = found && !isNoEmployer(found) && !(title && found.includes(title)) ? withoutCampaign(found) : undefined;
  // The page's own data may say the same city more fully.
  const fuller = sure?.location && posting?.location && includesName(posting.location, sure.location);
  const place = (fuller ? posting.location : sure?.location) ?? placeOf(page, posting, hints.location) ?? layout?.location;
  const location = place && !isNoPlace(place) ? place : undefined;
  return { ...(title ? { title } : {}), ...(company ? { company } : {}), ...(location ? { location } : {}) };
}

function pageTitles(page: HtmlPage): string[] {
  return [page.meta["og:title"], page.title, page.meta["twitter:title"]].flatMap((title) =>
    title ? [title.replace(/^(?:job application for|apply (?:for|to)|hiring:?|招聘[:：]?) /iu, "").trim()] : []);
}

function titleOf(page: HtmlPage, url: URL, posting: StructuredPosting | undefined, hinted: string | undefined): string | undefined {
  const titles = pageTitles(page);
  const headings = [...new Set(page.headings.map(withoutPay))].filter((heading) => heading.length >= 2 && heading.length <= 120
    && !SECTION.test(heading) && !headingKind(heading) && !isPageButton(heading));
  const owner = [page.meta["og:site_name"] ?? "", ...page.logos, ...page.named.employer].map((name) => squeeze(name.replace(SITE_WORDS, "")));
  const jobs = headings.filter((heading) => !owner.includes(squeeze(heading)) && !onHost(url, heading));
  const confirmed = jobs.filter((heading) => titles.some((title) => squeeze(title).includes(squeeze(heading))));
  const inData = posting?.title ? headings.filter((heading) => squeeze(posting.title!).includes(squeeze(heading))) : [];
  const roles = confirmed.filter(isRoleName);
  // The name of the site may stand in a heading too; the job comes first in the title of the page.
  const first = confirmed.filter((heading) => titles.some((title) => squeeze(title).startsWith(squeeze(heading))));
  return only(inData) ?? posting?.title ?? only(roles) ?? hinted ?? only(first) ?? only(headings.filter(isRoleName)) ?? only(confirmed)
    ?? titles.flatMap(titleIn)[0] ?? (titles.length ? undefined : only(jobs));
}

/** "Senior Engineer at Acme", "后端工程师-青橙数科招聘", "Acme - Senior Engineer". */
function titleIn(title: string): string[] {
  const hiring = splitHiring(title);
  if (hiring) return [hiring.role];
  const roles = partsOf(title).map(withoutPay).filter(isRoleName);
  return roles.length === 1 ? roles : [];
}

function withoutPay(text: string): string {
  const role = withoutFacts(text);
  return role && text.includes(role) && !/[（(]$/u.test(text.slice(0, text.indexOf(role)).trim()) && balanced(role) ? role : text;
}
function balanced(text: string): boolean { return (text.match(/[（(]/gu)?.length ?? 0) === (text.match(/[)）]/gu)?.length ?? 0); }

function partsOf(title: string): string[] {
  return title.split(/\s*[|｜_·•»>]\s*|\s+[-–—:]\s+|(?<=\p{Script=Han}[)）]?)\s*[-–—]\s*|\s*[-–—]\s*(?=\p{Script=Han})/u)
    .map((part) => part.trim()).filter(Boolean);
}

function companyOf(
  page: HtmlPage, adText: string, url: URL, posting: StructuredPosting | undefined, title: string | undefined,
): string | undefined {
  const lines = adText.split("\n");
  const hinted = readJdTextHints(title ? `${title}\n${adText}` : adText).company;
  if (writesForSomebody(lines)) return hinted;
  if (posting?.company && !NOT_THE_EMPLOYER.test(posting.company)) return posting.company;
  if (hinted) return hinted;
  const marked = only(page.named.employer.flatMap(employerName));
  if (marked) return marked;
  const titles = pageTitles(page).flatMap((text) => [splitHiring(text)?.employer ?? "", ...partsOf(text)]);
  const sources = [titles, [page.meta["og:site_name"] ?? "", page.meta["application-name"] ?? ""], page.logos];
  const named = [...new Set(sources.flat().flatMap(employerName))].filter((name) => !title || squeeze(name) !== squeeze(title));
  const sure = named.filter((name) => {
    const inSources = sources.filter((names) => names.some((other) => squeeze(other).includes(squeeze(name)))).length;
    return inSources + Number(onAddress(url, name)) + Number(includesName(`${adText}\n${page.chrome}`, name)) >= 2;
  });
  const boxed = labelledCompany(page.chrome);
  if (boxed) return boxed;
  // "…-找才网": beside another name, the one that calls itself a site is only where the job was found.
  const employers = sure.some((name) => !/网$/u.test(name)) ? sure.filter((name) => !/网$/u.test(name)) : sure;
  const shortest = employers.filter((name) => !employers.some((other) => other !== name && squeeze(name).includes(squeeze(other))));
  return only(shortest);
}

/** A part of a title, without the words of the site around it, when it can be the name of a company. */
function employerName(text: string): string[] {
  const name = text.replace(SITE_WORDS, "").replace(SITE_WORDS, "").trim();
  const fits = name.length >= 2 && name.length <= 60 && /\p{L}/u.test(name) && !NOT_THE_EMPLOYER.test(name) && !/招聘|[。！？!?]/u.test(name)
    && !SECTION.test(name) && !isNoEmployer(name) && !isRoleName(name) && !headingKind(name) && !isPageButton(name) && stated(name) === name
    && ZH_PLACES.exec(name)?.[0] !== name && !englishPlace(name) && !/^(?:full|part)[- ]time$|^remote$|^\d/iu.test(name);
  return fits ? [name] : [];
}

function includesName(text: string, name: string): boolean {
  if (/\p{Script=Han}/u.test(name)) return squeeze(text).includes(squeeze(name));
  return new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}(?![\\p{L}\\p{N}])`, "iu").test(text);
}

/** "fieldmoss.io" names whose site this is. */
function onHost(url: URL, name: string): boolean {
  const key = squeeze(name);
  return /^[a-z0-9]{3,}$/u.test(key) && url.hostname.split(".").slice(0, -1).some((label) => label.replaceAll("-", "") === key);
}

/** A job board puts the employer before the job: "boards.greenhouse.io/tallowworks/jobs/55". */
function onAddress(url: URL, name: string): boolean {
  const owners = url.pathname.split("/").filter(Boolean).slice(0, -1).slice(0, 2);
  return onHost(url, name) || (squeeze(name).length >= 3 && owners.some((part) => squeeze(part) === squeeze(name)));
}

function placeOf(page: HtmlPage, posting: StructuredPosting | undefined, hinted: string | undefined): string | undefined {
  const marked = [...new Set(page.named.place.map((text) => text.replace(/^(?:\p{Extended_Pictographic}\uFE0F?|(?:工作|上班|办公)?(?:地点|地址|城市)|(?:job |work )?locations?)[\s:：]*/iu, "")
    .replace(/[\s/|·,，]+$/u, "").trim()))].filter((text) => text.length >= 2 && text.length <= 80 && !SECTION.test(text)
    && !isPageButton(text) && !isNoPlace(text) && !/[?？。!]/u.test(text) && stated(text) === text);
  const fuller = marked.find((text) => hinted && squeeze(text).includes(squeeze(hinted)));
  // "Japan" read in passing is less than the page's data says: "Japan - Tokyo".
  const whole = hinted && posting?.location && includesName(posting.location, hinted) ? posting.location : hinted;
  return fuller ?? whole ?? ((marked.length <= 5 && marked.join("; ")) || posting?.location);
}

function only(values: readonly string[]): string | undefined {
  const distinct = [...new Map(values.map((value) => [squeeze(value), value])).values()];
  return distinct.length === 1 ? distinct[0] : undefined;
}
