import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import type { JobSourceListing } from "../src/agent-task/browser-lead-types.js";
import { TaskLifecycleController } from "../src/agent-task/task-lifecycle-controller.js";

// A shortlisted lead whose posting content later changes keeps its old
// score/shortlist and still satisfies the "all current leads evaluated" gate.
test("evaluation of the previous content does not satisfy the gate after the lead changes", async () => {
  const { services, task, run } = await setup();
  const listing = job("42", "Backend Engineer", "Remote, Go and Postgres");
  const lead = (await services.leads.ingest({
    taskId: task.id, source: "greenhouse", sourceKey: "acme",
    company: "Acme", listings: [listing],
  }))[0]!;
  await services.leads.evaluate({
    taskId: task.id, runId: run.id, leadId: lead.id,
    score: 92, shortlisted: true, rationale: "Remote Go role matches",
  });
  const changed = (await services.leads.ingest({
    taskId: task.id, source: "greenhouse", sourceKey: "acme",
    company: "Acme",
    listings: [{ ...listing, description: "Onsite only, 10 years of Java required" }],
  }))[0]!;
  assert.equal(changed.state, "changed");
  const lifecycle = new TaskLifecycleController("conversation", services);
  await assert.rejects(
    lifecycle.complete({ partial: false, summary: "done" }),
    /尚未记录匹配分/u,
    "changed lead still counted as evaluated by the pre-change evaluation",
  );
});

test("re-fetching an unevaluated changed lead does not hide the change", async () => {
  const { services, task } = await setup();
  const listing = job("7", "Data Engineer", "v1");
  await services.leads.ingest({
    taskId: task.id, source: "lever", sourceKey: "acme", company: "Acme", listings: [listing],
  });
  const second = { ...listing, description: "v2" };
  await services.leads.ingest({
    taskId: task.id, source: "lever", sourceKey: "acme", company: "Acme", listings: [second],
  });
  const third = (await services.leads.ingest({
    taskId: task.id, source: "lever", sourceKey: "acme", company: "Acme", listings: [second],
  }))[0]!;
  assert.notEqual(third.state, "unchanged",
    "a change nobody re-evaluated is reported as unchanged after one more fetch");
});

function job(externalId: string, role: string, description: string): JobSourceListing {
  return {
    externalId, company: "Acme", role, location: "Hong Kong",
    workplaceType: "hybrid", description,
    targetUrl: `https://jobs.example/${externalId}`, sourceUpdatedAt: null,
  };
}

async function setup() {
  const ownerId = "owner";
  const services = new AgentHarnessServices(
    ownerId,
    new AgentHarnessStateRepository(ownerId, new MemoryAgentHarnessStatePersistence()),
  );
  const task = await services.tasks.create("conversation", "Find roles");
  const now = Date.now();
  await services.grants.create({
    ownerId, taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: ["jobs.example"], blockedDomains: [],
    allowedActions: ["jobs.search", "jobs.evaluate", "task.lifecycle"],
    jobCriteria: {}, assetPolicy: {}, answerPolicy: {}, submissionBudget: {},
    unattended: true, validFrom: new Date(now - 1000).toISOString(),
    expiresAt: new Date(now + 60_000).toISOString(), policyVersion: "be3",
    confirmedByUserAt: new Date(now).toISOString(),
  });
  const run = await services.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  return { services, task, run };
}

test("the score and shortlist of the old posting are not shown for the changed one", async () => {
  const { services, task, run } = await setup();
  const ingest = (description: string) => services.leads.ingest({
    taskId: task.id, source: "lever", sourceKey: "acme", company: "Acme",
    listings: [job("9", "Backend Engineer", description)],
  });
  const lead = (await ingest("Remote, Go"))[0]!;
  const evaluate = (score: number) => services.leads.evaluate({
    taskId: task.id, runId: run.id, leadId: lead.id, score, shortlisted: score >= 80, rationale: "r",
  });
  await evaluate(92);
  assert.equal((await services.leads.latestEvaluations(task.id))[0]?.score, 92);
  await ingest("Onsite, Java");
  assert.deepEqual(await services.leads.latestEvaluations(task.id), []);
  await evaluate(30);
  assert.equal((await services.leads.latestEvaluations(task.id))[0]?.score, 30);
  assert.equal((await ingest("Onsite, Java"))[0]?.state, "unchanged");
  await services.leads.assertAllOpenLeadsEvaluated(task.id);
});

test("a job board that only bumps its update time does not void the score", async () => {
  const { services, task, run } = await setup();
  const ingest = (sourceUpdatedAt: string) => services.leads.ingest({
    taskId: task.id, source: "greenhouse", sourceKey: "acme", company: "Acme",
    listings: [{ ...job("11", "Backend Engineer", "Remote, Go"), sourceUpdatedAt }],
  });
  const lead = (await ingest("2026-12-01T00:00:00Z"))[0]!;
  await services.leads.evaluate({
    taskId: task.id, runId: run.id, leadId: lead.id, score: 92, shortlisted: true, rationale: "r",
  });
  await ingest("2026-12-02T00:00:00Z");
  assert.equal((await services.leads.latestEvaluations(task.id))[0]?.score, 92);
  await services.leads.assertAllOpenLeadsEvaluated(task.id);
});
