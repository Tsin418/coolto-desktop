import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository, MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import type { JobSourceListing } from "../src/agent-task/browser-lead-types.js";
import { registerAgentTaskIpc } from "../src/desktop/main/agent-task/agent-task-ipc.js";
import { readAgentTaskDetail } from "../src/desktop/main/agent-task/agent-task-view.js";
import type { SavedLeadView } from "../src/desktop/shared/types.js";
import { openStore } from "./support/tracker-real-store.js";

const { JdSyncStore } = await import("../src/desktop/main/jd-library/jd-sync-store.js");

const job = (externalId: string, over: Partial<JobSourceListing> = {}): JobSourceListing => ({
  externalId, company: "Acme", role: `Engineer ${externalId}`, location: "Hong Kong", workplaceType: null,
  description: `About job ${externalId}.\nRequirements:\n- Go ${externalId}\n- Postgres`,
  targetUrl: `https://jobs.lever.co/acme/${externalId}`, sourceUpdatedAt: null, ...over,
});

/** A finished task with its jobs, the real job library, and the real IPC handlers. */
async function world(listings: JobSourceListing[]) {
  const harness = new AgentHarnessServices("owner", new AgentHarnessStateRepository(
    "owner", new MemoryAgentHarnessStatePersistence()));
  const task = await harness.tasks.create("chat", "Find roles");
  await harness.grants.create({
    ownerId: "owner", taskId: task.id, taskGoalHash: task.goalHash, allowedDomains: [], blockedDomains: [],
    allowedActions: ["jobs.search", "task.lifecycle"], jobCriteria: {}, assetPolicy: {}, answerPolicy: {},
    submissionBudget: {}, unattended: true, validFrom: new Date(Date.now() - 1_000).toISOString(),
    expiresAt: new Date(Date.now() + 60_000).toISOString(), policyVersion: "be3",
    confirmedByUserAt: new Date().toISOString(),
  });
  await harness.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  const ingest = (values: JobSourceListing[]) => harness.leads.ingest({
    taskId: task.id, source: "lever", sourceKey: "acme", company: "Acme", listings: values,
  });
  const leads = await ingest(listings);
  const store = await openStore();
  const jds = new JdSyncStore(store, () => undefined);
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>();
  registerAgentTaskIpc({ handle: (name: string, run: never) => handlers.set(name, run) } as never,
    async () => ({ agentHarness: harness, jds }) as never, async () => ({ isOpen: true }) as never);
  const save = (leadId: unknown) => handlers.get("agent-tasks:save-lead")!({}, task.id, leadId) as Promise<SavedLeadView>;
  const dismiss = (leadId: unknown, dismissed: unknown) => handlers.get("agent-tasks:dismiss-lead")!({}, task.id, leadId, dismissed);
  const shown = async () => (await readAgentTaskDetail(harness, task.id)).leads;
  const idOf = (externalId: string) => leads.find((lead) => lead.externalId === externalId)!.id;
  return { harness, task, jds, save, dismiss, shown, idOf, ingest };
}

test("a found job is saved with its text, link and requirements, and saved only once", async () => {
  const { jds, save, shown, idOf } = await world([job("1")]);
  const saved = await save(idOf("1"));
  assert.equal(saved.outcome, "saved");
  const jd = await jds.getJd(saved.jdId);
  assert.deepEqual([jd.title, jd.company, jd.location, jd.sourceUrl],
    ["Engineer 1", "Acme", "Hong Kong", "https://jobs.lever.co/acme/1"]);
  assert.match(jd.rawText, /About job 1/u);
  assert.deepEqual(jd.requirements.map(({ text }) => text), ["Go 1", "Postgres"]);
  assert.equal((await shown())[0]!.savedJdId, saved.jdId);
  assert.deepEqual(await save(idOf("1")), { jdId: saved.jdId, outcome: "already_saved" });
  assert.equal((await jds.listJds()).items.length, 1);
});

test("the same page is the same job; the same title at the same company is saved with a hint", async () => {
  const { jds, save, idOf } = await world([
    job("1"), job("2", { role: "Engineer 1", location: "Singapore" }), job("3"),
  ]);
  const known = await jds.proposals.execute((await jds.proposals.prepareCreate({
    title: "My own note", company: null, location: null, rawText: "copied by hand",
    sourceUrl: "https://jobs.lever.co/acme/3", required: [], preferred: [],
  })).id);
  assert.deepEqual(await save(idOf("3")), { jdId: known.jdId, outcome: "already_saved" });
  const first = await save(idOf("1"));
  const second = await save(idOf("2"));
  assert.deepEqual([first.outcome, second.outcome], ["saved", "saved_similar"]);
  assert.notEqual(first.jdId, second.jdId);
});

// Companies post one text once per city. Applying to the second opened the page of the first.
test("one text on two pages is two jobs, and a copy without a link is still the same one", async () => {
  const text = "Build APIs.\nRequirements:\n- Go";
  const { harness, task, jds, save, idOf } = await world([
    job("1", { role: "Backend", description: text }),
    job("2", { role: "Backend", description: text, location: "Singapore" }),
    job("3", { role: "Copied", description: "Copied by hand" }),
  ]);
  const first = await save(idOf("1"));
  const second = await save(idOf("2"));
  assert.equal(second.outcome, "saved_similar");
  assert.equal((await jds.getJd(second.jdId)).sourceUrl, "https://jobs.lever.co/acme/2");
  assert.notEqual(first.jdId, second.jdId);
  await harness.leadDecisions.setSavedJob(task.id, idOf("2"), "from-another-task");
  assert.deepEqual(await save(idOf("2")), { jdId: second.jdId, outcome: "already_saved" }, "its own page wins");
  const copy = await jds.proposals.execute((await jds.proposals.prepareCreate({
    title: "Copied", company: "Acme", location: null, rawText: "Copied by hand",
    sourceUrl: null, required: [], preferred: [],
  })).id);
  assert.deepEqual(await save(idOf("3")), { jdId: copy.jdId, outcome: "already_saved" });
});

test("a saved job the user deleted is made again when it is saved again", async () => {
  const { harness, task, jds, save, idOf } = await world([job("1")]);
  await harness.leadDecisions.setSavedJob(task.id, idOf("1"), "deleted-since");
  const again = await save(idOf("1"));
  assert.equal(again.outcome, "saved");
  assert.equal((await jds.getJd(again.jdId)).title, "Engineer 1");
});

test("a dismissed job leaves the list of the Agent, stays dismissed after a new fetch, and can come back", async () => {
  const { harness, task, dismiss, shown, idOf, ingest } = await world([job("1"), job("2")]);
  await dismiss(idOf("1"), true);
  await dismiss(idOf("1"), true);
  await ingest([job("1", { description: "A new text" }), job("2")]);
  assert.deepEqual((await harness.leads.list(task.id)).map(({ externalId }) => externalId), ["2"]);
  assert.deepEqual((await shown()).map(({ id, dismissed }) => [id === idOf("1"), dismissed]).sort(),
    [[false, false], [true, true]].sort());
  await dismiss(idOf("1"), false);
  assert.equal((await harness.leads.list(task.id)).length, 2);
});

test("the main process checks what the window sends and explains a job that is gone", async () => {
  const { save, dismiss, idOf } = await world([job("1")]);
  await assert.rejects(save("no-such-job"), /这个岗位已不在任务结果里，请刷新后再试/u);
  for (const wrong of [undefined, 3, "", {}]) await assert.rejects(save(wrong), /ID 无效/u);
  await assert.rejects(dismiss(idOf("1"), "yes"), /ID 无效/u);
});
