/** The jobs a list page links to. */
import type { HtmlPage } from "../../net/html-page.js";
import { assertPublicHttpsUrl } from "../../net/public-https-policy.js";
import { hasBullet } from "../posting-lines.js";
import { factsOf, headingKind, isPageButton, isRoleName, withoutFacts } from "../posting-vocabulary.js";
import { normalizeJdSourceUrl } from "../source.js";
import type { JobPageLink } from "./job-page-types.js";

const MIN_JOBS = 3;
const MAX_JOBS = 100;
const JOB_ADDRESS = /job|career|position|vacanc|opening|posting|role|recruit|zhaopin|zpdetail|gangwei|zhiwei|employ|stellen|detail/iu;

/** Links that all look alike and lead to jobs. Fewer than three are not a list. */
export function jobsOnPage(page: HtmlPage, base: URL): JobPageLink[] {
  const groups = new Map<string, Map<string, JobPageLink>>();
  for (const { text, href } of page.links) {
    const url = addressOf(href, base);
    const title = titleOf(text);
    if (!url || !title) continue;
    const shape = `${url.host}${url.pathname.replace(/[^/]*\d[^/]*/gu, "#").replace(/\/[^/]{12,}$/u, "/#")}${url.hash ? "#" : ""}`;
    const group = groups.get(shape) ?? new Map<string, JobPageLink>();
    groups.set(shape, group);
    const key = normalizeJdSourceUrl(url.toString())!;
    if (!group.has(key)) group.set(key, { title, url: key });
  }
  const lists = [...groups].map(([shape, group]) => ({ shape, jobs: [...group.values()] })).filter(({ shape, jobs }) => {
    const roles = jobs.filter(({ title }) => isRoleName(title)).length;
    return jobs.length >= MIN_JOBS && (roles * 2 >= jobs.length || (JOB_ADDRESS.test(shape) && roles > 0));
  });
  return lists.sort((left, right) => right.jobs.length - left.jobs.length)[0]?.jobs.slice(0, MAX_JOBS) ?? [];
}

function addressOf(href: string, base: URL): URL | undefined {
  try { return assertPublicHttpsUrl(new URL(href, base).toString()); } catch { return undefined; }
}

function titleOf(text: string): string | undefined {
  const title = withoutFacts(text) && text.includes(withoutFacts(text)) ? withoutFacts(text) : text;
  const fits = title.length >= 2 && title.length <= 100 && !isPageButton(title) && !headingKind(title) && !hasBullet(title)
    && factsOf(title).join("").length < title.length;
  return fits ? title : undefined;
}
