import type { DesktopApi, FoundJobView, JobSearchQuery, JobSearchResult, JobSearchState } from "@desktop/types";

const DAY = 86_400_000;

/** Sample results for the demo in a browser, which reads no job source. */
export function createDemoJobSearchApi(now: Date): DesktopApi["jobSearch"] {
  const ago = (days: number) => new Date(now.getTime() - days * DAY).toISOString();
  const job = (id: string, title: string, company: string, location: string, days: number, more: Partial<FoundJobView> = {}): FoundJobView => ({
    id, title, company, location, remote: false, pay: null, sourceId: "tencent", sourceName: "腾讯招聘", alsoOn: [],
    updatedAt: ago(days), closesAt: null, url: `https://example.com/jobs/${id}`, notice: null, unsureOfPlace: false,
    isNew: false, dismissed: false, jdId: null, applied: false, viewed: false, years: null, match: null, ...more,
  });
  const jobs = [
    job("demo:1", "AI 产品经理", "云杉智能", "上海", 1),
    job("demo:2", "高级产品经理（企业服务）", "星海科技", "上海、北京", 2, { alsoOn: ["国家大学生就业服务平台"] }),
    job("demo:3", "数据产品经理", "青禾出行", "上海", 4, { sourceId: "didi", sourceName: "滴滴招聘", jdId: "demo-jd-1" }),
    job("demo:4", "Product Manager, Payments", "Harbor Labs", "Shanghai, China", 6,
      { sourceId: "workable", sourceName: "Workable", pay: "USD 60,000–90,000 / year", closesAt: ago(-20) }),
    job("demo:5", "产品运营经理（跨境电商与本地生活服务方向，负责东南亚市场）", "云杉智能", "", 9, { sourceId: "didi", sourceName: "滴滴招聘", unsureOfPlace: true }),
  ];
  let state: JobSearchState = {
    lastQuery: null, companyFilter: { keyword: "产品经理", city: "上海" }, knownCompaniesCheckedOn: "2026-12-24", watch: true, checking: false, unsaved: [],
    knownCompanies: [
      { name: "Harbor Labs", pageUrl: "https://job-boards.greenhouse.io/harborlabs", hiresIn: "china", followed: true },
      { name: "North Pier", pageUrl: "https://jobs.lever.co/northpier", hiresIn: "overseas", followed: false },
    ],
    companies: [{
      id: "greenhouse/harborlabs", company: "Harbor Labs", system: "Greenhouse", pageUrl: "https://job-boards.greenhouse.io/harborlabs",
      checkedAt: ago(0), problem: null, open: 42, fitting: 1, newCount: 1,
      jobs: [job("demo:6", "Senior Product Manager", "Harbor Labs", "Shanghai", 0, { sourceId: "greenhouse/harborlabs", sourceName: "Greenhouse", isNew: true })],
    }],
  };
  const all = () => [...jobs, ...state.companies.flatMap((company) => company.jobs)];
  const result = (query: JobSearchQuery): JobSearchResult => ({
    query, jobs: jobs.map((item) => ({ ...item })), done: true, elsewhere: 0,
    sources: ([["tencent", "腾讯招聘", 2], ["didi", "滴滴招聘", 1], ["workable", "Workable", 1],
      ["baidu", "百度招聘", 0, "太久没有回应，请稍后再试"]] as const).map(([id, name, kept, problem]) => ({
      id, name, home: "https://example.com/", moreUrl: "https://example.com/search", state: problem ? "failed" as const : "done" as const,
      kept, read: kept * 12, total: problem ? null : kept * 12, message: problem ?? null, readAt: now.toISOString(),
    })),
  });
  const changed = (next: Partial<JobSearchState>) => { state = { ...state, ...next }; return Promise.resolve(state); };
  return {
    state: async () => state,
    search: async ({ query }) => { state = { ...state, lastQuery: query }; return result(query); },
    last: async () => state.lastQuery ? result(state.lastQuery) : null,
    onProgress: () => () => undefined,
    sites: async () => [
      { id: "boss", name: "BOSS 直聘", url: "https://www.zhipin.com/web/geek/jobs", cityFilled: true },
      { id: "liepin", name: "猎聘", url: "https://www.liepin.com/zhaopin/", cityFilled: false },
    ],
    detail: async (id) => {
      const found = all().find((item) => item.id === id);
      if (!found) throw new Error("这个岗位的内容已经不在了，请重新搜索");
      return { job: found, text: "岗位职责\n1. 负责核心产品的规划和迭代\n2. 与设计、研发和运营一起推进上线\n\n任职要求\n1. 3 年以上产品经验\n2. 熟悉数据分析" };
    },
    save: async (ids) => {
      for (const item of all()) if (ids.includes(item.id)) item.jdId ??= "demo-jd-1";
      return { saved: ids.map((id) => ({ id, jdId: "demo-jd-1" })), existing: [], failed: [] };
    },
    keep: async () => undefined,
    dismiss: async ({ jobIds, dismissed }) => { for (const item of all()) if (jobIds.includes(item.id)) item.dismissed = dismissed; },
    follow: async () => { throw new Error("认不出这个招聘页用的系统。可以在内置浏览器里打开它，看到合适的岗位点「收下岗位」"); },
    unfollow: (id) => changed({ companies: state.companies.filter((company) => company.id !== id) }),
    check: () => changed({}),
    setCompanyFilter: (companyFilter) => changed({ companyFilter }),
    setWatch: (watch) => changed({ watch }),
    seen: (id) => changed({ companies: state.companies.map((company) => company.id === id
      ? { ...company, newCount: 0, jobs: company.jobs.map((item) => ({ ...item, isNew: false })) } : company) }),
    board: async () => ({ provider: "greenhouse", sourceKey: "harborlabs", company: "Harbor Labs", pageUrl: "https://job-boards.greenhouse.io/harborlabs", open: 42, applyHosts: [] }),
    onChanged: () => () => undefined,
  };
}
