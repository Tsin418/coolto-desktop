import assert from "node:assert/strict";
import test from "node:test";

import type { ApplicationCreateInput, ApplicationUpdateInput } from "../src/tracker/types.js";
import { emptyOffer } from "../src/tracker/offer.js";
import { noop, openStore, putAsset } from "./support/tracker-real-store.js";

const { ApplicationSyncStore } = await import(
  "../src/desktop/main/application-library/application-sync-store.js");
const { ApplicationProposalService } = await import(
  "../src/desktop/main/application-library/application-proposal-service.js");
const { InterviewSyncStore } = await import("../src/desktop/main/tracker/interview-sync-store.js");
const { InterviewProposalService } = await import("../src/desktop/main/tracker/interview-proposal-service.js");

async function setup() {
  const store = await openStore();
  const applications = new ApplicationSyncStore(store, noop);
  const proposals = new ApplicationProposalService(store, applications);
  const jobs = () => store.listEntities("job_description");
  return { store, applications, proposals, jobs };
}
const input = (overrides: Partial<ApplicationCreateInput> = {}): ApplicationCreateInput => ({
  jdId: null, resumeId: null, resumeFileId: null, companyName: "星河科技", roleName: "后端开发工程师",
  deliveryMethod: "platform_chat", ...overrides,
});
const correction = (overrides: Partial<ApplicationUpdateInput>): ApplicationUpdateInput => ({
  jdId: null, resumeId: null, companyName: "星河科技", roleName: "后端开发工程师",
  deliveryMethod: "platform_chat", targetUrl: null, appliedAt: null, pendingConfirmation: false,
  companyBusiness: null, roleSummary: null, companyCulture: null, rejectionReason: null, ...overrides,
});

test("company and role are enough: application and job are saved in one step", async () => {
  const { store, applications, proposals, jobs } = await setup();
  const view = await proposals.prepareCreate(input({ targetUrl: "https://jobs.example.com/1", contact: "HR 王女士" }));
  assert.equal(view.jd?.created, true);
  assert.equal(view.resume, null);
  assert.equal(jobs().length, 0, "preparing writes nothing");

  const saved = await proposals.execute(view.id);
  assert.ok("companyName" in saved);
  const [job] = jobs();
  assert.equal(saved.jdId, job!.entityId);
  assert.deepEqual([job!.payload.title, job!.payload.company, job!.payload.rawText, job!.payload.sourceUrl],
    ["后端开发工程师", "星河科技", "", "https://jobs.example.com/1"]);
  assert.deepEqual([saved.resumeId, saved.resumeFileId, saved.resumeContentHashSnapshot, saved.contact],
    [null, null, null, "HR 王女士"]);
  const option = (await applications.listReferenceOptions()).jds[0];
  assert.deepEqual([option?.withoutText, option?.url], [true, "https://jobs.example.com/1"]);
  assert.equal(store.listEntities("application").length, 1);
});

test("a failed write leaves neither the job nor the application", async () => {
  const { store, proposals, jobs } = await setup();
  const view = await proposals.prepareCreate(input());
  const enqueueMany = store.enqueueMany.bind(store);
  store.enqueueMany = (mutations) => enqueueMany([...mutations, { ...mutations[0]!, expectedVersion: 9 }]);
  await assert.rejects(proposals.execute(view.id));
  assert.equal(jobs().length, 0);
  assert.equal(store.listEntities("application").length, 0);
});

test("the job of the same company and title is used again", async () => {
  const { store, proposals, jobs } = await setup();
  putAsset(store, "job_description", "jd-old", { title: "后端开发工程师", company: "星河科技", status: "archived" });
  putAsset(store, "job_description", "jd-1", { title: "后端 开发工程师", company: "星河科技" });
  const first = await proposals.prepareCreate(input());
  assert.deepEqual([first.jd?.id, first.jd?.created], ["jd-1", undefined]);
  await proposals.execute(first.id);
  const second = await proposals.prepareCreate(input());
  assert.equal(second.duplicate?.count, 1, "the same job a second time is pointed out");
  assert.equal(jobs().length, 2);
});

test("a job saved while the review was open is linked instead of a second one", async () => {
  const { store, proposals, jobs } = await setup();
  const view = await proposals.prepareCreate(input());
  putAsset(store, "job_description", "jd-late", { title: "后端开发工程师", company: "星河科技" });
  const saved = await proposals.execute(view.id);
  assert.equal("jdId" in saved && saved.jdId, "jd-late");
  assert.equal(jobs().length, 1);
});

test("without company or role nothing can be recorded", async () => {
  const { proposals } = await setup();
  await assert.rejects(proposals.prepareCreate(input({ companyName: " " })), /公司和岗位/u);
  await assert.rejects(proposals.prepareCreate(input({ roleName: "" })), /公司和岗位/u);
});

test("an offer is stored with the application; a writer that does not know it keeps it", async () => {
  const { applications, proposals } = await setup();
  const { id } = await proposals.execute((await proposals.prepareCreate(input({ referralCode: "A1" }))).id);
  const { jdId } = await applications.getApplication(id);
  const offer = { ...emptyOffer(), salary: 30_000, salaryMonths: 15, city: "杭州", replyBy: "2027-01-05" };
  await proposals.execute((await proposals.prepareUpdate(id, correction({ jdId, offer }))).id);
  await proposals.execute((await proposals.prepareUpdate(id, correction({ jdId, roleSummary: "后端" }))).id);
  const saved = await applications.getApplication(id);
  assert.deepEqual(saved.offer, offer);
  assert.equal(saved.referralCode, "A1");
  assert.equal(saved.roleSummary, "后端");
  await assert.rejects(proposals.prepareUpdate(id, correction({ jdId: null })), /请选择投递的岗位/u);
});

test("an arranged interview can move the application on in the same save", async () => {
  const { store, applications, proposals } = await setup();
  const { id } = await proposals.execute((await proposals.prepareCreate(input())).id);
  const interviews = new InterviewSyncStore(store, noop);
  const interviewProposals = new InterviewProposalService(interviews);
  const value = {
    interviewType: "assessment", roundNumber: 1, scheduledAt: null, timezone: "Asia/Shanghai", status: "scheduled",
  } as const;
  await interviewProposals.execute((await interviewProposals.prepareCreate(id, value)).id);
  assert.equal((await applications.getApplication(id)).status, "applied", "only when the user asked for it");
  await interviewProposals.execute((await interviewProposals.prepareCreate(id, { ...value, roundNumber: 2 }, true)).id);
  assert.equal((await applications.getApplication(id)).status, "interviewing");
  const steps = store.listEntities("application_status_event");
  assert.deepEqual(steps.map(({ payload }) => [payload.fromStatus, payload.toStatus]), [["applied", "interviewing"]]);
  await interviewProposals.execute((await interviewProposals.prepareCreate(id, { ...value, roundNumber: 3 }, true)).id);
  assert.equal(store.listEntities("application_status_event").length, 1, "already there: no second step");
});

test("the short name of a company finds the job saved under its registered name", async () => {
  const { store, proposals, jobs } = await setup();
  putAsset(store, "job_description", "jd-1", { title: "后端开发工程师", company: "深圳青橙数科有限公司" });
  const view = await proposals.prepareCreate(input({ companyName: "青橙数科" }));
  assert.deepEqual([view.jd?.id, view.jd?.created], ["jd-1", undefined]);
  await proposals.execute(view.id);
  assert.equal(jobs().length, 1);
  assert.equal((await proposals.prepareCreate(input({ companyName: "蓝橙数科" }))).jd?.created, true);
});

test("an application whose resume is not known may be this one; two known resumes are two applications", async () => {
  const { store, proposals } = await setup();
  putAsset(store, "job_description", "jd-1", { title: "后端开发工程师", company: "星河科技" });
  for (const id of ["r-1", "r-2"]) putAsset(store, "resume", id, { title: id, contentHash: "a".repeat(64) });
  await proposals.execute((await proposals.prepareCreate(input())).id);
  assert.equal((await proposals.prepareCreate(input({ resumeId: "r-1" }))).duplicate?.count, 1);

  putAsset(store, "job_description", "jd-2", { title: "测试", company: "星河科技" });
  await proposals.execute((await proposals.prepareCreate(input({ jdId: "jd-2", resumeId: "r-1" }))).id);
  assert.equal((await proposals.prepareCreate(input({ jdId: "jd-2", resumeId: "r-2" }))).duplicate, null);
});
