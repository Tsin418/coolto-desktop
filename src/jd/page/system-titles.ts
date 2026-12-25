/**
 * The page title of a recruiting system or job site, read the way that one writes it. Its address
 * says which it is, so the employer in such a title needs no second sign.
 */
export interface SystemNames { title?: string; company?: string }

/** Words a company adds to its name in the title of its own recruiting site. */
const SITE = /[-\s]?(?:社会|校园|实习生?|人才)?招聘(?:门户|官网|网站)?$/u;

type Reader = (title: string, headings: readonly string[]) => SystemNames | undefined;
const pair = (pattern: RegExp, title: number, company: number): Reader => (text) => {
  const found = pattern.exec(text);
  return found ? { title: found[title]!.trim(), company: found[company]!.trim() } : undefined;
};
const siteOnly: Reader = (title) => {
  const company = title.replace(SITE, "").trim();
  return company && !/[|｜_]|\s[-–—]\s|详情|职位|岗位/u.test(company) ? { company } : undefined;
};
const feishu: Reader = (text) => {
  const found = /^(.+) - ([^-]+?)-?(?:社会|校园|实习生)招聘$/u.exec(text);
  return found ? { title: found[1]!.trim(), company: found[2]!.trim() } : undefined;
};

const SYSTEMS: ReadonlyArray<readonly [RegExp, Reader]> = [
  [/(?:^|\.)(?:mokahr\.com|zhiye\.com)$/u, siteOnly],
  [/\.jobs\.(?:feishu\.cn|f\.mioffice\.cn)$/u, feishu],
  [/^(?:job-)?boards(?:\.eu)?\.greenhouse\.io$/u, pair(/^Job Application for (.+) at (.+)$/u, 1, 2)],
  [/^jobs(?:\.eu)?\.lever\.co$/u, pair(/^(.+?) - (.+)$/u, 2, 1)],
  [/^jobs\.ashbyhq\.com$/u, pair(/^(.+) @ (.+)$/u, 1, 2)],
  [/^apply\.workable\.com$|\.teamtailor\.com$/u, pair(/^(.+) - ([^-]+)$/u, 1, 2)],
  [/\.recruitee\.com$/u, pair(/^(.+?) - (.+)$/u, 2, 1)],
  [/(?:^|\.)iguopin\.com$/u, pair(/^(.+?)-([^-]+)-国聘$/u, 1, 2)],
  [/^jobs\.smartrecruiters\.com$/u, (text, headings) => {
    const found = /^(.+?) \| SmartRecruiters$/u.exec(text)?.[1];
    const title = headings.find((heading) => found?.endsWith(` ${heading}`));
    return title ? { title, company: found!.slice(0, -title.length).trim() } : undefined;
  }],
];

export function systemNames(url: URL, pageTitle: string, headings: readonly string[]): SystemNames {
  const reader = SYSTEMS.find(([host]) => host.test(url.hostname))?.[1];
  return reader?.(pageTitle.trim(), headings) ?? {};
}
