import assert from "node:assert/strict";
import test from "node:test";

import type { AgentTool } from "@earendil-works/pi-agent-core";
import { createActionApprovalManager } from "../src/actions/create-action-approvals.js";
import { toolsForConversationRun } from "../src/desktop/main/agent-task/conversation-tool-scope.js";
import { createToolRegistry } from "../src/tools/registry.js";
import type { DeliveryResumeFile } from "../src/delivery-resume-files/types.js";
import { noop, openStore, putAsset } from "./support/tracker-real-store.js";

const { ApplicationSyncStore } = await import(
  "../src/desktop/main/application-library/application-sync-store.js");
const { ApplicationProposalService } = await import(
  "../src/desktop/main/application-library/application-proposal-service.js");

// A non-literal specifier keeps this renderer module out of the Node type check.
const fieldValueModule = "../src/desktop/renderer/src/app/approval-field-value.js";
const { approvalFieldValue } = await import(fieldValueModule);

const NAME = "prepare_application_record";
const HASH = "a".repeat(64);
const file = {
  id: "file-1", title: "张三-后端", type: "pdf", sha256: "f".repeat(64),
} as DeliveryResumeFile;

async function setup() {
  const store = await openStore();
  putAsset(store, "job_description", "jd-1", { title: "后端开发工程师", company: "星河科技" });
  putAsset(store, "job_description", "jd-2", { title: "数据工程师" });
  putAsset(store, "resume", "res-1", { title: "通用简历", contentHash: HASH });
  const applications = new ApplicationSyncStore(store, noop, { list: async () => [file] });
  const applicationProposals = new ApplicationProposalService(store, applications);
  const approvals = createActionApprovalManager({
    experienceWriter: {} as never, importProposalStore: {} as never, applicationProposals,
  });
  const tools = createToolRegistry({ applicationProposals, approvalManager: approvals });
  const tool = tools.find((item) => item.name === NAME) as AgentTool | undefined;
  assert.ok(tool, "the chat has a tool to record an application");
  const run = (value: object) => tool.execute("call", value as never);
  const card = () => approvals.listPending()[0]!;
  return { store, applications, approvals, tools, run, card };
}
const fields = (card: { preview: { summary: Array<{ label: string; value: string }> } }) =>
  Object.fromEntries(card.preview.summary.map(({ label, value }) => [label, value]));
const day = (offset: number) => {
  const date = new Date(Date.now() + offset * 86_400_000);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0")).join("-");
};

test("an application told in the chat is written only after the user accepts the card", async () => {
  const { applications, approvals, run, card } = await setup();
  await run({ jdId: "jd-1", resumeId: "res-1", appliedAt: day(-1), deliveryMethod: "email_fill" });
  assert.equal((await applications.listApplications({})).items.length, 0);
  assert.equal(fields(card())["岗位"], "后端开发工程师 · 星河科技");
  assert.equal(fields(card())["实际投递的简历"], "通用简历");
  const method = card().preview.summary.find((item) => item.label === "投递方式")!;
  assert.equal(approvalFieldValue(method), "邮件投递");

  await approvals.resolve(card().id, { type: "accept" });
  const [saved] = (await applications.listApplications({})).items;
  assert.deepEqual([saved!.companyName, saved!.roleName, saved!.jdId, saved!.resumeId,
    saved!.resumeContentHashSnapshot, saved!.deliveryMethod, saved!.status],
  ["星河科技", "后端开发工程师", "jd-1", "res-1", HASH, "email_fill", "applied"]);
  assert.equal(new Date(saved!.appliedAt!).toLocaleDateString("sv-SE"), day(-1));
});

test("company and role are enough: the job is saved with the application", async () => {
  const { store, applications, approvals, run, card } = await setup();
  await run({ companyName: "远山网络", roleName: "测试工程师", deliveryMethod: "referral", contact: "李雷", referralCode: "YS-88" });
  assert.equal(fields(card())["岗位"], "测试工程师 · 远山网络");
  assert.equal(fields(card())["用到的简历"], "没有填写");
  assert.equal(fields(card())["内推码"], "YS-88");
  assert.equal(store.listEntities("job_description").length, 2, "nothing is saved before the user accepts");
  await approvals.resolve(card().id, { type: "accept" });
  const [saved] = (await applications.listApplications({})).items;
  assert.deepEqual([saved!.resumeId, saved!.resumeTitleSnapshot, saved!.deliveryMethod, saved!.contact, saved!.referralCode],
    [null, null, "referral", "李雷", "YS-88"]);
  assert.equal(store.getEntity("job_description", saved!.jdId!)?.payload.company, "远山网络");
});

test("a rejected card writes nothing", async () => {
  const { applications, approvals, run, card } = await setup();
  await run({ jdId: "jd-1", resumeId: "res-1" });
  await approvals.resolve(card().id, { type: "reject" });
  assert.equal((await applications.listApplications({})).items.length, 0);
});

test("an uploaded original file can be the resume that was sent", async () => {
  const { applications, approvals, run, card } = await setup();
  await run({ jdId: "jd-1", resumeFileId: "file-1" });
  assert.equal(fields(card())["实际投递的原始简历"], "张三-后端");
  await approvals.resolve(card().id, { type: "accept" });
  const [saved] = (await applications.listApplications({})).items;
  assert.deepEqual([saved!.resumeFileId, saved!.resumeContentHashSnapshot], ["file-1", file.sha256]);
});

test("the company comes from the saved job; without one the Agent has to ask", async () => {
  const { run, card } = await setup();
  await assert.rejects(run({ jdId: "jd-2", resumeId: "res-1" }), /哪家公司/u);
  await run({ jdId: "jd-2", resumeId: "res-1", companyName: "远山网络" });
  assert.equal(fields(card())["岗位"], "数据工程师 · 远山网络");
});

test("a saved company is not replaced by what the model says", async () => {
  const { run, card } = await setup();
  await run({ jdId: "jd-1", resumeId: "res-1", companyName: "别的公司" });
  assert.equal(fields(card())["岗位"], "后端开发工程师 · 星河科技");
});

test("a second application for the same job and resume is pointed out", async () => {
  const { approvals, run, card } = await setup();
  await run({ jdId: "jd-1", resumeId: "res-1" });
  await approvals.resolve(card().id, { type: "accept" });
  await run({ jdId: "jd-1", resumeId: "res-1" });
  assert.match(card().preview.warnings?.join() ?? "", /已经有投递记录/u);
});

test("what does not exist or cannot be true is refused before a card is shown", async () => {
  const { approvals, run } = await setup();
  await assert.rejects(run({ jdId: "jd-1", resumeId: "res-1", appliedAt: day(2) }), /投递时间/u);
  await assert.rejects(run({ jdId: "jd-1", resumeId: "res-1", appliedAt: "昨天" }), /投递时间/u);
  await assert.rejects(run({ companyName: "远山网络" }), /什么岗位/u);
  await assert.rejects(run({ jdId: "jd-1", resumeId: "res-1", resumeFileId: "file-1" }), /只能选择一份/u);
  await assert.rejects(run({ jdId: "jd-404", resumeId: "res-1" }), /不存在/u);
  assert.equal(approvals.listPending().length, 0);
});

test("the tool is there in a normal chat, not while a mail is read and not in a task", async () => {
  const { tools } = await setup();
  const has = (...args: [Parameters<typeof toolsForConversationRun>[1], Parameters<typeof toolsForConversationRun>[2]?]) =>
    toolsForConversationRun(tools, ...args).some((tool) => tool.name === NAME);
  assert.equal(has(false, "discovery"), true);
  assert.equal(has(false, "mail"), false);
  assert.equal(has({ capabilityProfile: "browser_enhance",
    allowedActions: ["tracker.application.read", "tracker.application.create"] }), false);
});

test("the card shows the link that will be saved, without what tracks the visitor", async () => {
  const { applications, approvals, run, card } = await setup();
  await run({ companyName: "远山网络", roleName: "测试工程师", targetUrl: "https://jobs.example.com/1" });
  assert.equal(fields(card())["岗位链接"], "https://jobs.example.com/1");
  await approvals.resolve(card().id, { type: "accept" });
  assert.equal((await applications.listApplications({})).items[0]!.targetUrl, "https://jobs.example.com/1");
});

test("a second record that names the resume is pointed out when the first one named none", async () => {
  const { approvals, run, card } = await setup();
  await run({ jdId: "jd-1" });
  await approvals.resolve(card().id, { type: "accept" });
  await run({ jdId: "jd-1", resumeId: "res-1" });
  assert.deepEqual(card().preview.warnings, ["这个岗位已经有投递记录，确认是又投了一次再确认。"]);
});
