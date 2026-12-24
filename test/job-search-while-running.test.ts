import assert from "node:assert/strict";
import test from "node:test";

import type { JobReader } from "../src/job-search/types.js";
import type { JobSearchResult } from "../src/desktop/shared/types.js";
import { setup } from "./support/job-search-setup.js";
import { fixture } from "./support/job-source-fixtures.js";

const ANY = { keyword: "", city: "", kind: "social" } as const;

/** Didi's list with these jobs; everything not named is the same in all of them, the text too. */
function didiList(rows: ReadonlyArray<Record<string, unknown>>): string {
  const list = JSON.parse(fixture("didi-list.json")) as { data: { items: Array<Record<string, unknown>> } };
  const [one] = list.data.items;
  list.data.items = rows.map((row) => ({ ...one, ...row }));
  return JSON.stringify(list);
}

/** Answers of these hosts wait until `release` is called. */
function holdBack(sites: ReturnType<typeof setup>["sites"], host: string): () => void {
  let release: () => void = () => undefined;
  const wait = new Promise<void>((resolve) => { release = resolve; });
  const reader = sites.fetcher.reader.bind(sites.fetcher);
  sites.fetcher.reader = (hosts, signal): JobReader => {
    const real = reader(hosts, signal);
    return hosts.some((name) => name.includes(host)) ? { ...real, json: async (url, init) => { await wait; return real.json(url, init); } } : real;
  };
  return release;
}

const later = () => new Promise((resolve) => setTimeout(resolve, 5));

test("two openings with one text are two saved jobs, each with its own address", async () => {
  const { service, jobs } = setup([["/front/list", didiList([{ jdId: 1, workArea: "北京市" }, { jdId: 2, workArea: "上海市" }, { jdId: 3, workArea: "上海市" }])]]);
  const found = await service.search(ANY, false, () => undefined);
  const ids = found.jobs.map(({ id }) => id).sort();
  const { saved } = await service.save(ids);
  assert.equal(saved.length, 3);
  assert.equal(new Set(jobs.items.map(({ sourceUrl }) => sourceUrl)).size, 3);
  for (const { id, jdId } of saved) assert.deepEqual((await service.save([id])).existing, [{ id, jdId }], "found again by its address");
  assert.equal(jobs.items.length, 3);
});

test("the same opening on another site is not saved twice, and stays marked", async () => {
  const { service, jobs } = setup([["/front/list", didiList([{ jdId: 1, workArea: "上海市" }])]]);
  const [job] = (await service.search(ANY, false, () => undefined)).jobs;
  const { text } = await service.detail(job!.id);
  jobs.items.push({ id: "jd-other", title: job!.title, company: job!.company, location: "上海", sourceUrl: "https://www.liepin.com/job/1.shtml", rawText: text, required: [], preferred: [] });
  assert.deepEqual((await service.save([job!.id])).existing, [{ id: job!.id, jdId: "jd-other" }]);
  assert.equal((await service.search(ANY, false, () => undefined)).jobs[0]!.jdId, "jd-other");
  jobs.items.length = 0;
  assert.equal((await service.last())!.jobs[0]!.jdId, null, "not once it was deleted");
});

test("one job clicked twice is saved once", async () => {
  const { service, jobs } = setup([["/front/list", didiList([{ jdId: 1 }])]]);
  const [job] = (await service.search(ANY, false, () => undefined)).jobs;
  const answers = await Promise.all([service.save([job!.id]), service.save([job!.id])]);
  assert.equal(jobs.items.length, 1);
  assert.deepEqual(answers.map(({ saved, existing }) => [saved.length, existing.length]), [[1, 0], [0, 1]]);
});

test("a job saved or put away while other sources still answer stays so", async () => {
  const { service, sites } = setup([["/front/list", didiList([{ jdId: 1 }, { jdId: 2, workArea: "上海市" }])], ["/Query?", fixture("tencent-list.json")]]);
  const release = holdBack(sites, "tencent");
  const steps: JobSearchResult[] = [];
  const running = service.search(ANY, false, (step) => steps.push(step));
  while (!steps.at(-1)?.jobs.length) await later();
  const [saved, away] = steps.at(-1)!.jobs.map(({ id }) => id);
  await service.save([saved!]);
  await service.dismiss([away!], true);
  release();
  const { jobs } = await running;
  assert.ok(jobs.length > 2);
  assert.equal(jobs.find(({ id }) => id === saved)!.jdId, "jd-1");
  assert.equal(jobs.find(({ id }) => id === away)!.dismissed, true);
});

test("what the user does while a company is read is not undone by the reading", async () => {
  const board = JSON.parse(fixture("ashby.json")) as { jobs: Array<Record<string, unknown>> };
  const replies: Array<[string, string]> = [["job-board/notion", JSON.stringify(board)]];
  const { service, clock, sites } = setup(replies);
  await service.follow("https://jobs.ashbyhq.com/notion");
  board.jobs.push({ ...board.jobs[0]!, id: "another", title: "Another role", jobUrl: "https://jobs.ashbyhq.com/notion/another" });
  replies[0]![1] = JSON.stringify(board);
  clock.now = new Date("2026-12-24T15:00:00Z");
  assert.equal((await service.check()).companies[0]!.newCount, 1);

  clock.now = new Date("2026-12-24T23:00:00Z");
  let release = holdBack(sites, "ashby");
  let checking = service.check();
  await later();
  await service.seen("ashby/notion");
  release();
  assert.equal((await checking).companies[0]!.newCount, 0, "seen stays seen");

  clock.now = new Date("2026-12-25T08:00:00Z");
  release = holdBack(sites, "ashby");
  checking = service.check();
  await later();
  await service.unfollow("ashby/notion");
  release();
  assert.deepEqual((await checking).companies, [], "and is not followed again");
});

test("a search works when its words cannot be remembered", async () => {
  const broken = setup([["/front/list", didiList([{ jdId: 1 }])]], undefined, { write: async () => { throw new Error("系统安全存储不可用"); } });
  assert.equal((await broken.service.search(ANY, false, () => undefined)).jobs.length, 1);
});

test("a whole board that was just read answers other words without another request", async () => {
  const { service, sites } = setup([["job-board/notion", fixture("ashby.json")]]);
  await service.follow("https://jobs.ashbyhq.com/notion");
  const asked = sites.asked.length;
  const all = (await service.state()).companies[0]!.fitting;
  const [title] = (await service.state()).companies[0]!.jobs.map((job) => job.title);
  const narrowed = await service.setCompanyFilter({ keyword: title!, city: "" });
  assert.equal(sites.asked.length, asked);
  assert.ok(narrowed.companies[0]!.fitting < all && narrowed.companies[0]!.fitting > 0);
});

test("a job that is gone is said to be that, not a wrong address", async () => {
  const { service } = setup([["/Query?", fixture("tencent-list.json")]]);
  const { jobs, sources } = await service.search({ ...ANY, keyword: "产品经理" }, false, () => undefined);
  await assert.rejects(service.detail(jobs[0]!.id), { message: "这个岗位可能已经下线" });
  // Nobody typed the address of a source, so nobody can correct it.
  assert.equal(sources.find(({ id }) => id === "didi")!.message, "网站改版了，暂时读不出岗位");
});
