/** The jobs a list page links to. */
import type { HtmlPage } from "../../net/html-page.js";
import { assertPublicHttpsUrl } from "../../net/public-https-policy.js";
import { hasBullet } from "../posting-lines.js";
import { factsOf, headingKind, isPageButton, isRoleName, withoutFacts } from "../posting-vocabulary.js";
import { usableJdSourceUrl } from "../source.js";
import type { JobPageLink } from "./job-page-types.js";

const MIN_JOBS = 3;
const MAX_JOBS = 100;
const FILTER = /^(?:q|query|key(?:word)?s?|search|page(?:no|num|size)?|offset|sort.*|order.*|loc(?:ation)?s?.*|city.*|country|region|area|team.*|dep(?:artmen)?ts?.*|commitment|workplace.*|(?:job)?(?:type|level|category|function)s?|salary.*|experience|degree|remote|lang(?:uage)?|locale|utm_.*)(?:\[\d*\])?$/iu;
const JOB_ADDRESS = /job|intern\/|career|position|vacanc|opening|posting|role|recruit|zhaopin|zpdetail|gangwei|zhiwei|employ|stellen|detail/iu;

/** Links that all look alike and lead to jobs. Fewer than three are not a list. */
export function jobsOnPage(page: HtmlPage, base: URL): JobPageLink[] {
  const groups = new Map<string, Map<string, JobPageLink>>();
  for (const { text, href } of page.links) {
    const url = addressOf(href, base);
    const title = titleOf(text);
    const key = url && usableJdSourceUrl(url.toString());
    if (!url || !key || !title || onlyFilters(url, base)) continue;
    const shape = `${url.host}${url.pathname.replace(/[^/]*\d[^/]*/gu, "#").replace(/\/[^/]{12,}$/u, "/#")}${url.hash ? "#" : ""}`;
    const group = groups.get(shape) ?? new Map<string, JobPageLink>();
    groups.set(shape, group);
    if (!group.has(key)) group.set(key, { title, url: key });
  }
  const lists = [...groups].map(([shape, group]) => ({ shape, jobs: [...group.values()] })).filter(({ shape, jobs }) => {
    const roles = jobs.filter(({ title }) => isRoleName(title)).length;
    return jobs.length >= MIN_JOBS && (roles * 2 >= jobs.length || (JOB_ADDRESS.test(shape) && roles > 0));
  });
  return lists.sort((left, right) => right.jobs.length - left.jobs.length)[0]?.jobs.slice(0, MAX_JOBS) ?? [];
}

/** Some sites draw a few characters with a font of their own; without it they are only gaps. */
function readable(text: string): string {
  return text.replace(/&#x([ef][0-9a-f]{3});?/giu, "\uE000").replace(/实习[\uE000-\uF8FF]/gu, "实习生").replace(/[\uE000-\uF8FF]+/gu, "")
    .replace(/【\s*】|（\s*）|\(\s*\)/gu, "").trim();
}

/** "All", "Remote", "Next page": the same list again with other parameters. */
function onlyFilters(url: URL, base: URL): boolean {
  if (url.host !== base.host || url.pathname.replace(/\/+$/u, "") !== base.pathname.replace(/\/+$/u, "")) return false;
  return [...url.searchParams.keys()].every((key) => FILTER.test(key)) && !/\/.*\d/u.test(url.hash);
}

function addressOf(href: string, base: URL): URL | undefined {
  try { return assertPublicHttpsUrl(new URL(href, base).toString()); } catch { return undefined; }
}

function titleOf(shown: string): string | undefined {
  const text = readable(shown);
  const title = withoutFacts(text) && text.includes(withoutFacts(text)) ? withoutFacts(text) : text;
  const fits = title.length >= 2 && title.length <= 100 && !isPageButton(title) && !headingKind(title) && !hasBullet(title)
    && factsOf(title).join("").length < title.length;
  return fits ? title : undefined;
}
