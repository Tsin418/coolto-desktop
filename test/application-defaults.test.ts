import assert from "node:assert/strict";
import test from "node:test";

import { loadComponent, mountSfc, registerSfc, settle, stubs, type FakeNode } from "./support/tracker-sfc.js";

registerSfc(["ApplicationCreateDialog", "ApplicationEditorFields", "ApplicationProposalSummary"]);

const jd = (id: string, over: object) => ({ id, title: id, company: "星河", rawText: "", sourceUrl: null,
  delivery: { email: null }, ...over });
const jobs = [jd("web", { sourceUrl: "https://jobs.example.com/1" }), jd("chat", { sourceUrl: "https://www.zhipin.com/job/1" }), jd("bare", {})];
let draft: Record<string, unknown> = { messages: {} };
(globalThis as any).window = { coolto: {
  jobAssets: { get: async () => ({ jds: jobs }) }, apply: { get: async () => ({ draft }) },
} };
const references = {
  jds: jobs.map(({ id, title }) => ({ id, title })), resumes: [{ id: "r", title: "通用简历" }],
  files: [{ id: "other", title: "旧版", type: "pdf" }, { id: "main", title: "首选", type: "pdf", preferred: true }],
};

async function open(initial?: Record<string, unknown>) {
  const reviews: any[] = [];
  const view = mountSfc(await loadComponent("ApplicationCreateDialog"), {
    references, initial: { companyName: "星河", roleName: "后端", ...initial }, onSave: (value: unknown) => reviews.push(value),
  });
  await settle();
  const review = () => {
    view.root.byTag("form")[0]!.props.onSubmit({ preventDefault: () => undefined });
    return reviews.at(-1);
  };
  return { ...view, review };
}

test("a new record takes the preferred resume and the way the job says, and both can be changed", async (t) => {
  const form = await open({ jdId: "web" });
  t.after(form.unmount);
  assert.deepEqual([form.review().resumeFileId, form.review().deliveryMethod], ["main", "form_fill"]);
  stubs("DialogSelect").at(-1)!["onUpdate:modelValue"]("");
  await settle();
  assert.deepEqual([form.review().resumeFileId, form.review().resumeId], [null, null]);
});

test("the way follows a chat job, the panel's choice, and stays unsaid when nothing is known", async (t) => {
  const chat = await open({ jdId: "chat" });
  t.after(chat.unmount);
  assert.equal(chat.review().deliveryMethod, "platform_chat");
  const bare = await open({ jdId: "bare" });
  t.after(bare.unmount);
  assert.equal(bare.review().deliveryMethod, "manual");
  draft = { messages: {}, way: "referral", resume: { kind: "library", id: "r" } };
  const chosen = await open({ jdId: "web" });
  t.after(chosen.unmount);
  assert.deepEqual([chosen.review().deliveryMethod, chosen.review().resumeId, chosen.review().resumeFileId], ["referral", "r", null]);
  draft = { messages: {} };
});

test("what the page that opened the form said is kept", async (t) => {
  const form = await open({ jdId: "web", resumeId: "r", deliveryMethod: "email_fill" });
  t.after(form.unmount);
  assert.deepEqual([form.review().resumeId, form.review().resumeFileId, form.review().deliveryMethod], ["r", null, "email_fill"]);
});
