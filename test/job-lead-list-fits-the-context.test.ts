import assert from "node:assert/strict";
import test from "node:test";

import type { JobScoutController, JobScoutLeadView } from "../src/job-scout/job-scout-controller.js";
import { createJobScoutTools } from "../src/tools/job-scout-tools.js";

function lead(index: number, overrides: Partial<JobScoutLeadView> = {}): JobScoutLeadView {
  return {
    id: `lead-${index}`, source: "greenhouse", sourceKey: "acme", company: "Acme",
    role: `Engineer ${index}`, location: "Hong Kong", workplaceType: null,
    description: `Posting ${index}. ${"Needs Go. ".repeat(600)}`,
    targetUrl: `https://jobs.example/${index}`, state: "new",
    score: null, shortlisted: false, rationale: null, ...overrides,
  };
}

function tools(leads: JobScoutLeadView[]) {
  const controller = {
    fetch: async () => ({ leads: structuredClone(leads), note: "读到 1 家公司" }),
    list: async () => structuredClone(leads),
  } as unknown as JobScoutController;
  const byName = new Map(createJobScoutTools(controller).map((tool) => [tool.name, tool]));
  return async (name: string) => {
    const result = await byName.get(name)!.execute("call", {
      provider: "greenhouse", sourceKey: "acme", company: "Acme",
    } as never);
    const text = result.content.map((part) => part.type === "text" ? part.text : "").join("");
    const page = JSON.parse(text.slice(text.indexOf("{"))) as {
      count: number; unevaluated: number; notShown: number;
      leads: Array<Partial<JobScoutLeadView> & { id: string }>;
    };
    return { text, page };
  };
}

// A company board can hold hundreds of postings of several KB each. Sending all of them in one
// tool result exceeds every model's context window, so the run failed right after the fetch.
for (const name of ["fetch_job_source", "list_job_leads"]) {
  test(`${name} stays small for a board with 500 postings and says how many are left`, async () => {
    const { text, page } = await tools(Array.from({ length: 500 }, (_, i) => lead(i)))(name);
    assert.ok(text.length < 100_000, `${text.length} characters`);
    assert.equal(page.count, 500);
    assert.equal(page.unevaluated, 500);
    assert.ok(page.leads.length > 0);
    assert.equal(page.leads.length + page.notShown, 500);
    for (const item of page.leads) assert.match(item.description!, /^Posting \d+\..*Needs Go\. $/u);
    assert.match(text, /list_job_leads/u);
  });
}

test("evaluating what is shown brings up the next postings until none are left", async () => {
  const leads = Array.from({ length: 60 }, (_, index) => lead(index));
  const list = tools(leads);
  let rounds = 0;
  for (;;) {
    const { page } = await list("list_job_leads");
    const open = page.leads.filter((item) => item.score === null);
    if (page.unevaluated === 0) break;
    assert.ok(open.length > 0, "an unevaluated posting must always be reachable");
    for (const item of open) {
      Object.assign(leads.find((value) => value.id === item.id)!, { score: 50, rationale: "no" });
    }
    rounds += 1;
    assert.ok(rounds < 30);
  }
  assert.ok(leads.every((value) => value.score !== null));
});

test("evaluated postings keep their result when their text no longer fits", async () => {
  const leads = Array.from({ length: 40 }, (_, index) =>
    lead(index, { score: index === 39 ? 95 : 40, shortlisted: index === 39, rationale: "r" }));
  const { page } = await tools(leads)("list_job_leads");
  assert.equal(page.leads[0]!.id, "lead-39", "shortlisted postings come first");
  assert.equal(page.leads.length, 40);
  assert.equal(page.notShown, 0);
  assert.equal(page.leads.at(-1)!.score, 40);
});

test("a small result is complete", async () => {
  const leads = [lead(1), lead(2, { score: 90, shortlisted: true, rationale: "fits" })];
  const { page } = await tools(leads)("list_job_leads");
  assert.deepEqual(page.leads, leads);
  assert.equal(page.notShown, 0);
});

test("one very long posting is still shown", async () => {
  const { page } = await tools([lead(1, { description: "长".repeat(20_000) }), lead(2)])("list_job_leads");
  assert.equal(page.leads[0]!.description!.length, 20_000);
});
