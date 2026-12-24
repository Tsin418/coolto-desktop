import assert from "node:assert/strict";
import test from "node:test";

import { nextBrowserPageHandoffNavigation } from "../src/browser/browser-agent-task-navigation.js";
import { savedApplyDraft } from "../src/apply/saved-apply-draft.js";
import { companyReferral, referralFor } from "../src/apply/referral.js";
import { formInstruction } from "../src/browser/form-instructions.js";
import { jobLookup } from "../src/desktop/main/browser/browser-jobs-ipc.js";
import { parseChoice } from "../src/desktop/main/apply/apply-ipc-validation.js";
import { fileCopyCommand } from "../src/desktop/main/apply/copy-file-to-clipboard.js";

const RECORDS = [
  { companyName: "星河 科技", contact: "旧同学", referralCode: "OLD", deliveryMethod: "referral", createdAt: "2026-01-01" },
  { companyName: "星河科技", contact: "王同学", referralCode: "NT2026", deliveryMethod: "referral", createdAt: "2026-03-01" },
  { companyName: "星河科技", contact: "猎头甲", referralCode: null, deliveryMethod: "headhunter", createdAt: "2026-06-01" },
  { companyName: "蓝湖", contact: "李同学", referralCode: "LH", deliveryMethod: "referral", createdAt: "2026-04-01" },
];

test("the next job of a company is offered who referred last time, never a recruiter", () => {
  assert.deepEqual(companyReferral(RECORDS, "星河科技"), { contact: "王同学", code: "NT2026" });
  assert.equal(companyReferral(RECORDS, "别家"), undefined);
  assert.equal(companyReferral(RECORDS, ""), undefined);
});

test("what was offered goes along for a referral only; what was typed goes along as typed", () => {
  const known = { contact: "王同学", code: "NT2026" };
  assert.deepEqual(referralFor({ way: "referral" }, known), known);
  assert.equal(referralFor({ way: "web" }, known), undefined);
  assert.equal(referralFor({ way: "referral", referral: { contact: "", code: "" } }, known), undefined);
  assert.deepEqual(referralFor({ way: "web", referral: { contact: "", code: " X1 " } }, known), { contact: "", code: "X1" });
});

test("the draft keeps them, and the page cannot send more than they may hold", () => {
  const draft = savedApplyDraft({ jdId: "j", referral: { contact: "王同学", code: "NT" }, messages: {} });
  assert.deepEqual(draft?.referral, { contact: "王同学", code: "NT" });
  assert.equal("referral" in savedApplyDraft({ jdId: "j" })!, false);
  assert.throws(() => parseChoice({ jdId: "j", referral: { contact: "x".repeat(241), code: "" } }));
});

test("filling the form of the job knows the referral code", async () => {
  const jd = { id: "j", title: "产品经理", company: "星河科技", sourceUrl: "https://jobs.example/apply" };
  const lookup = jobLookup(async () => ({
    jds: { listJds: async () => ({ items: [jd] }) } as never, resumes: { listResumes: async () => [] },
    applications: { listApplications: async () => ({ items: RECORDS.map((record) => ({ jdId: null, ...record })) }) },
    applyDrafts: { get: async () => ({ jdId: "j", way: "referral" as const, resume: null, messages: {}, updatedAt: "" }) },
  }));
  const job = await lookup(["https://jobs.example/apply"]);
  assert.deepEqual(job?.referral, { contact: "王同学", code: "NT2026" });
  const text = formInstruction(
    { title: "申请", url: jd.sourceUrl, job: { title: jd.title, company: jd.company, referral: job!.referral! } }, "fill_form", "申请",
    (template, values) => template.replace(/\{(\w+)\}/gu, (_match, name: string) => values[name] ?? ""),
  );
  assert.match(text, /内推码是“NT2026”/u);
  assert.match(text, /内推人是“王同学”/u);
});

test("copying a file hands its path over as data", () => {
  const path = "C:\\下载\\a'; Remove-Item x.pdf";
  const windows = fileCopyCommand(path, "win32", { SystemRoot: "C:\\Windows" })!;
  assert.equal(windows.env.COOLTO_COPY_FILE, path);
  assert.equal(windows.args.join(" ").includes("Remove-Item"), false);
  const mac = fileCopyCommand("/tmp/a \"b\".pdf", "darwin", {})!;
  assert.equal(mac.args.at(-1), "/tmp/a \"b\".pdf");
  assert.equal(fileCopyCommand(path, "linux", {}), undefined);
});

test("the referral reaches the chat together with the job of the page", () => {
  const job = { title: "产品经理", company: "星河科技", referral: { contact: "王同学", code: "NT2026" } };
  const next = nextBrowserPageHandoffNavigation(undefined,
    { title: "申请", url: "https://jobs.example/apply", intent: "fill_form", job });
  assert.deepEqual(next?.page.job?.referral, job.referral);
});
