import assert from "node:assert/strict";
import test from "node:test";

import { CompanyBoards } from "../src/job-search/board-reader.js";
import { followed } from "../src/job-search/followed-companies.js";
import { emptySearchState } from "../src/job-search/search-state.js";
import { PoliteJobFetcher } from "../src/job-search/job-reader.js";
import type { JobSearchResult } from "../src/desktop/shared/types.js";
import { setup } from "./support/job-search-setup.js";

const QUERY = { keyword: "product manager", city: "London", kind: "social" } as const;
const posting = (id: number, company: string, title: string, location = "London, England", content = "Own the roadmap.") => ({
  id, title, company_name: company, location: { name: location }, absolute_url: `https://boards.greenhouse.io/x/jobs/${id}`,
  content, updated_at: "2026-12-20T00:00:00Z",
});
const greenhouse = (...jobs: object[]) => JSON.stringify({ jobs });
const WORKABLE = JSON.stringify({
  totalSize: 1,
  jobs: [{ id: "w1", title: "Product Manager", company: { title: "Figma" }, locations: ["London, England"],
    url: "https://jobs.workable.com/view/w1", updated: "2026-12-21T00:00:00Z", workplace: "on_site" }],
});
const replies = (): Array<[string, string | number]> => [
  ["/api/v1/jobs", WORKABLE],
  ["boards/figma/jobs", greenhouse(posting(1, "Figma", "Product Manager", "London, England"), posting(2, "Figma", "Designer"),
    posting(3, "Figma", "Engineer", "London, England", "You work with a product manager."), posting(4, "Figma", "Product Manager", "Tokyo"))],
  ["boards/linear/jobs", greenhouse(posting(5, "Linear", "Senior Product Manager"))],
  ["boards/palantir/jobs", 500],
];
const addresses = ["figma", "linear", "palantir"].map((key) => `https://boards.greenhouse.io/${key}`);
const boardRequests = (asked: Array<{ url: URL }>) => asked.filter(({ url }) => url.pathname.includes("/boards/")).length;

async function follower() {
  const made = setup(replies());
  made.stored.value = { ...emptySearchState(), companies: ["figma", "linear", "palantir"].map((key) => followed(
    { id: `greenhouse/${key}`, provider: "greenhouse", sourceKey: key, company: key[0]!.toUpperCase() + key.slice(1) }, "2026-12-24T00:00:00Z")) };
  return made;
}

test("a search also lists the fitting jobs of followed companies, once each, and says which were read", async () => {
  const { service } = await follower();
  const result = await service.search(QUERY, false, () => undefined);
  assert.deepEqual(result.jobs.map(({ title, company }) => `${company}: ${title}`).sort(),
    ["Figma: Product Manager", "Linear: Senior Product Manager"]);
  const figma = result.jobs.find(({ company }) => company === "Figma")!;
  assert.deepEqual([figma.sourceName, figma.alsoOn], ["公司官网", ["Workable"]], "the company's own page wins");
  const companies = result.sources.filter((source) => source.followed);
  assert.deepEqual(companies.map(({ name, state }) => [name, state]), [["Figma", "done"], ["Linear", "done"], ["Palantir", "failed"]]);
  assert.match(companies[2]!.message!, /稍后再试/u);
  assert.ok(result.done);
  assert.match((await service.detail(figma.id)).text, /roadmap/u);
});

test("without a followed company the search asks and answers as before", async () => {
  const { service, sites } = setup(replies());
  const result = await service.search(QUERY, false, () => undefined);
  assert.equal(result.sources.some((source) => source.followed), false);
  assert.deepEqual(result.jobs.map(({ sourceName }) => sourceName), ["Workable"]);
  assert.equal(boardRequests(sites.asked), 0);
});

test("a board read a moment ago is not asked again, whatever the words", async () => {
  const { service, sites, clock } = await follower();
  await service.search(QUERY, false, () => undefined);
  assert.equal(boardRequests(sites.asked), 3);
  await service.search({ ...QUERY, keyword: "designer" }, false, () => undefined);
  await service.search(QUERY, true, () => undefined);
  assert.equal(boardRequests(sites.asked), 3, "kept boards answer, and a failed one rests");
  clock.now = new Date(clock.now.getTime() + 2 * 60_000);
  await service.search(QUERY, true, () => undefined);
  assert.equal(boardRequests(sites.asked), 4, "searching again retries the failed one");
});

test("all thirty followed boards stay at hand between two searches", async () => {
  let asked = 0;
  const boards = new CompanyBoards(new PoliteJobFetcher(async () => { asked += 1; return new Response('{"jobs":[]}'); }, { spacingMs: 0 }),
    async (url) => ({ url: new URL(url), body: "", cut: false }));
  for (let round = 0; round < 2; round += 1) {
    for (let index = 0; index < 30; index += 1) await boards.read("greenhouse", `c${index}`, { keyword: "", city: "" });
  }
  assert.equal(asked, 30);
});

test("the others are listed while one company is slow", async () => {
  const made = await follower();
  let release = () => undefined as void;
  const slow = new Promise<void>((resolve) => { release = resolve; });
  const send = made.sites.fetch;
  const steps: JobSearchResult[] = [];
  const fetcher = new PoliteJobFetcher(async (url, init) => { if (url.includes("boards/figma")) await slow; return send(url, init); }, { spacingMs: 0 });
  const service = made.make(fetcher);
  const running = service.search(QUERY, false, (step) => steps.push(step));
  for (let turn = 0; turn < 200 && !steps.at(-1)?.jobs.some(({ company }) => company === "Linear"); turn += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  const early = steps.at(-1)!;
  assert.ok(!early.done && early.jobs.some(({ company }) => company === "Linear"));
  assert.equal(early.sources.find(({ name }) => name === "Figma")!.state, "waiting");
  release();
  assert.ok((await running).jobs.some(({ company, sourceName }) => company === "Figma" && sourceName === "公司官网"));
});

test("what a search read also brings the followed list up to date", async () => {
  const { service, changes } = await follower();
  await service.search(QUERY, false, () => undefined);
  const companies = changes.at(-1)!.companies;
  assert.deepEqual(companies.map(({ checkedAt }) => checkedAt !== null), [true, true, false]);
});

test("a company that was never read, as after restoring a backup, is read once when the page opens", async () => {
  const { service, sites, changes } = await follower();
  const state = await service.state();
  assert.equal(state.checking, true);
  for (let turn = 0; turn < 200 && changes.at(-1)?.checking !== false; turn += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  await new Promise((resolve) => setTimeout(resolve, 20));
  const after = await service.state();
  assert.deepEqual(after.companies.map(({ checkedAt }) => checkedAt !== null), [true, true, false]);
  assert.match(after.companies[2]!.problem!, /稍后再试/u);
  await service.state();
  assert.equal(boardRequests(sites.asked), 3, "not again and again");
});


test("once the network is back, the next search reads the companies again like every other source", async () => {
  const made = await follower();
  let offline = true;
  const send = made.sites.fetch;
  const fetcher = new PoliteJobFetcher(async (url, init) => {
    if (offline) throw new TypeError("fetch failed");
    return send(url, init);
  }, { spacingMs: 0 });
  const service = made.make(fetcher);
  const lost = await service.search(QUERY, false, () => undefined);
  assert.deepEqual(lost.sources.filter(({ followed }) => followed).map(({ state }) => state), ["failed", "failed", "failed"]);
  offline = false;
  const back = await service.search(QUERY, false, () => undefined);
  assert.deepEqual(back.sources.filter(({ followed }) => followed).map(({ state }) => state), ["done", "done", "failed"]);
});
