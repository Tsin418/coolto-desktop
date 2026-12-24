import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository, MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { BOARD_PROVIDERS } from "../src/job-search/boards/board-address.js";
import { boardDomains, type BoardPage, JOB_BOARDS } from "../src/job-search/boards/index.js";
import type { FoundJob } from "../src/job-search/types.js";
import { JobScoutController } from "../src/job-scout/job-scout-controller.js";
import { chooseJobListings, type JobSourceBoards, MAX_LEADS_PER_READ } from "../src/job-scout/job-source-choice.js";
import { resumeJobLoopTemplate } from "../src/tools/ai-native-loop-templates.js";

const SOURCE = "ashby/acme";
function job(id: string, title: string, location = "Shanghai", extra: Partial<FoundJob> = {}): FoundJob {
  return {
    id: `${SOURCE}:${id}`, source: SOURCE, sourceName: "Ashby", title, company: "Acme", location, remote: false,
    pay: null, updatedAt: "2026-12-20T00:00:00.000Z", closesAt: null, url: `https://jobs.ashbyhq.com/acme/${id}`,
    text: `About ${title}`, complete: true, notice: null, ...extra,
  };
}
function boards(jobs: () => FoundJob[], extra: Partial<BoardPage> = {}) {
  const detailed: string[] = [];
  const value: JobSourceBoards = {
    read: async () => ({ company: "Acme", jobs: jobs(), total: jobs().length, partial: false, ...extra }),
    detail: async (found) => {
      detailed.push(found.id);
      if (found.title.includes("gone")) throw new Error("offline");
      return { ...found, text: `Whole text of ${found.title}`, complete: true };
    },
  };
  return { detailed, value };
}
const REQUEST = { provider: "ashby", sourceKey: "acme", company: "Acme", keyword: "", city: "" } as const;
const LARGE = [
  ...Array.from({ length: 900 }, (_, index) => job(`sales-${index}`, "Account Executive")),
  ...Array.from({ length: 60 }, (_, index) => job(`pm-${index}`, "Product Manager", index % 2 ? "Shanghai" : "London")),
];

test("of a large company only the jobs that fit best reach the model", async () => {
  const { listings, openIds, note } = await chooseJobListings(boards(() => LARGE).value, { ...REQUEST, keyword: "产品经理", city: "上海" });
  assert.equal(listings.length, MAX_LEADS_PER_READ);
  assert.ok(listings.every(({ role, location }) => role === "Product Manager" && location === "Shanghai"));
  assert.equal(openIds?.length, 960);
  assert.match(note, /在招 960 个.*筛出 30 个.*20 个/u);
});

test("a large company cannot be read without saying what to look for", async () => {
  await assert.rejects(chooseJobListings(boards(() => LARGE).value, REQUEST), /在招 960 个.*keyword/u);
  const small = await chooseJobListings(boards(() => LARGE.slice(0, 5)).value, REQUEST);
  assert.equal(small.listings.length, 5);
});

test("a short list entry gets its whole text; one whose page is gone still counts", async () => {
  const { value, detailed } = boards(() => [
    job("1", "Designer", "Shanghai", { complete: false, text: "" }), job("2", "Designer gone", "Shanghai", { complete: false, text: "" }), job("3", "Designer"),
  ]);
  const { listings } = await chooseJobListings(value, { ...REQUEST, keyword: "designer" });
  assert.deepEqual(new Map(listings.map(({ externalId, description }) => [externalId, description])),
    new Map([["1", "Whole text of Designer"], ["2", ""], ["3", "About Designer"]]));
  assert.equal(detailed.length, 2);
});

test("a problem names the company", async () => {
  const value = { ...boards(() => []).value, read: async () => { throw new Error("网站暂时读不了，请稍后再试"); } };
  await assert.rejects(chooseJobListings(value, REQUEST), /^Error: Acme：网站暂时读不了/u);
});

async function running(allowedDomains: string[], source: JobSourceBoards) {
  const services = new AgentHarnessServices("owner", new AgentHarnessStateRepository("owner", new MemoryAgentHarnessStatePersistence()));
  const task = await services.tasks.create("conversation", "Find roles");
  const now = Date.now();
  await services.grants.create({
    ownerId: "owner", taskId: task.id, taskGoalHash: task.goalHash, allowedDomains, blockedDomains: [],
    allowedActions: ["jobs.search", "jobs.evaluate", "task.lifecycle"],
    jobCriteria: { sources: [{ provider: "ashby", sourceKey: "acme", company: "Acme" }] },
    assetPolicy: {}, answerPolicy: {}, submissionBudget: {}, unattended: true,
    validFrom: new Date(now - 1000).toISOString(), expiresAt: new Date(now + 60_000).toISOString(),
    policyVersion: "be3", confirmedByUserAt: new Date(now).toISOString(),
  });
  await services.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  return { services, task, controller: new JobScoutController("conversation", services, source) };
}

test("another keyword adds jobs, and only a job that is really gone is closed", async () => {
  let open = LARGE;
  const { controller, services, task } = await running(["api.ashbyhq.com"], boards(() => open).value);
  const ask = (keyword: string) => controller.fetch({ provider: "ashby", sourceKey: "acme", company: "Acme", keyword, city: "上海" });
  const first = await ask("产品经理");
  assert.equal(first.leads.length, 20);
  assert.equal((await ask("account executive")).leads.length, 40, "what was found before stays open");
  const gone = first.leads[0]!;
  open = LARGE.filter(({ url }) => url !== gone.targetUrl);
  await ask("account executive");
  const closed = (await services.leads.list(task.id, true)).filter(({ state }) => state === "closed");
  assert.deepEqual(closed.map(({ id }) => id), [gone.id]);
});

test("a system that hands out only a part of its jobs says nothing about the others", async () => {
  let open = [job("1", "Designer"), job("2", "Designer")];
  const { controller } = await running(["api.ashbyhq.com"], boards(() => open, { partial: true, total: 4000 }).value);
  const ask = () => controller.fetch({ provider: "ashby", sourceKey: "acme", company: "Acme", keyword: "designer" });
  await ask();
  open = [job("2", "Designer")];
  assert.equal((await ask()).leads.length, 2);
});

test("a site the user did not allow is not asked", async () => {
  const { controller } = await running(["jobs.lever.co"], boards(() => []).value);
  await assert.rejects(controller.fetch({ provider: "ashby", sourceKey: "acme", company: "Acme" }), /未授权：api\.ashbyhq\.com/u);
});

test("a task may open the pages of every system it can read, and no other", () => {
  const keys = { workday: "acme/wd5/Careers", moka: "social/acme/123", teamtailor: "careers.acme.example" } as Record<string, string>;
  for (const provider of BOARD_PROVIDERS) {
    const sourceKey = keys[provider] ?? "acme";
    const domains = boardDomains(provider, sourceKey);
    assert.ok(domains.includes(new URL(JOB_BOARDS[provider].pageUrl(sourceKey)).hostname), provider);
    for (const host of JOB_BOARDS[provider].hosts(sourceKey)) assert.ok(domains.includes(host), host);
  }
  const loop = (sourceKey: string) => resumeJobLoopTemplate({
    conversationId: "c", goal: "g", resumeId: "r", resumeTitle: "t", resumeContentHash: "a".repeat(64),
    sources: [{ provider: "workday", sourceKey, company: "Acme" }], applicationDomains: [], expiresAt: new Date().toISOString(),
  });
  assert.deepEqual(loop("acme/wd5/Careers").allowedDomains, ["acme.wd5.myworkdayjobs.com"]);
  assert.throws(() => loop("evil.example/#"), /Acme 的招聘页地址无效/u);
});
