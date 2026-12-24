import assert from "node:assert/strict";
import test from "node:test";

import {
  applicationRecord, loadComponent, mountSfc, registerSfc, settle, stubs, type FakeNode,
} from "./support/tracker-sfc.js";

registerSfc(["ApplicationCreateDialog", "ApplicationEditorFields", "ApplicationProposalSummary"]);

const ROLE = "后端开发工程师";
const references = {
  jds: [
    { id: "jd-1", title: ROLE, company: "星河科技" },
    { id: "jd-2", title: ROLE, company: "远山网络" },
    { id: "jd-old", title: "旧岗位", archived: true },
  ],
  resumes: [
    { id: "r-general", title: "通用简历" },
    { id: "r-1", title: ROLE, targetJdTitle: ROLE, targetJdCompany: "星河科技" },
    { id: "r-2", title: ROLE, targetJdTitle: ROLE, targetJdCompany: "远山网络" },
  ],
  files: [{ id: "f-1", title: "张三-后端", type: "pdf" }],
};

let importFile: () => Promise<unknown> = async () => undefined;
(globalThis as any).window = { coolto: { deliveryResumeFiles: { importFile: () => importFile() } } };

const labels = (index: number) => Object.fromEntries((stubs("DialogSelect")[index]!.options as any[])
  .map((option) => [option.value, option.label]));
const choose = (index: number, value: string) =>
  stubs("DialogSelect")[index]!["onUpdate:modelValue"](value);
const JD = 1;
const RESUME = 2;

async function createForm(props: Record<string, unknown> = {}) {
  const reviews: any[] = [];
  let refreshed = 0;
  const view = mountSfc(await loadComponent("ApplicationCreateDialog"), {
    references, onSave: (value: unknown) => reviews.push(value),
    onReferencesChanged: () => { refreshed += 1; },
    initial: { companyName: "星河科技", roleName: ROLE, jdId: "jd-1" }, ...props,
  });
  const submit = view.root.byClass("primary-button")[0] as FakeNode;
  return {
    ...view, reviews, refreshed: () => refreshed, canSubmit: () => !submit.props.disabled,
    review: () => {
      view.root.byTag("form")[0]!.props.onSubmit({ preventDefault: () => undefined });
      return reviews.at(-1);
    },
  };
}

test("an application can be recorded with an uploaded original resume", async (t) => {
  const form = await createForm();
  t.after(form.unmount);
  assert.equal(labels(RESUME)["file:f-1"], "张三-后端 · 原始简历（PDF）");
  assert.equal(labels(RESUME)[""], "没有用到简历");
  assert.equal(form.canSubmit(), true, "a resume is not required");
  choose(RESUME, "file:f-1");
  await settle();
  assert.equal(form.canSubmit(), true);
  const input = form.review();
  assert.equal(input.resumeFileId, "f-1");
  assert.equal(input.resumeId, null);

  choose(RESUME, "r-1");
  await settle();
  const changed = form.review();
  assert.equal(changed.resumeId, "r-1");
  assert.equal(changed.resumeFileId, null, "one resume, never two");
});

test("a file can be added from the form and is then the chosen resume", async (t) => {
  const form = await createForm();
  t.after(form.unmount);
  const add = form.root.byClass("tracker-form-add-file")[0]!;
  importFile = async () => { throw new Error("最多保存 10 份原始简历，请先删除一份后重试"); };
  await add.props.onClick();
  await settle();
  assert.match(form.root.text, /最多保存 10 份原始简历/u);

  importFile = async () => undefined;
  await add.props.onClick();
  await settle();
  assert.doesNotMatch(form.root.text, /最多保存/u, "a canceled choice is not an error");
  assert.equal(form.review().resumeFileId, null);

  importFile = async () => ({ id: "f-new", title: "李四简历", type: "docx" });
  await add.props.onClick();
  await settle();
  assert.equal(labels(RESUME)["file:f-new"], "李四简历 · 原始简历（Word）");
  assert.equal(form.refreshed(), 1);
  assert.equal(form.review().resumeFileId, "f-new");
});

test("the same role at two companies can be told apart", async (t) => {
  const form = await createForm();
  t.after(form.unmount);
  assert.equal(labels(JD)["jd-1"], `${ROLE} · 星河科技`);
  assert.equal(labels(JD)["jd-2"], `${ROLE} · 远山网络`);
  assert.equal(labels(RESUME)["r-1"], `${ROLE} · 针对性简历 · 星河科技`);
  assert.equal(labels(RESUME)["r-2"], `${ROLE} · 针对性简历 · 远山网络`);
  assert.equal(labels(RESUME)["r-general"], "通用简历", "the kind is not said twice");
});

test("an archived job or a deleted asset is offered only where they are already used", async (t) => {
  const form = await createForm();
  assert.equal(labels(JD)["jd-old"], undefined);
  form.unmount();

  const { applicationFormOf } = await import(
    "../src/desktop/renderer/src/tracker/application-form.js");
  const current = applicationRecord("app", { jdId: "jd-old", resumeId: "r-gone",
    resumeTitleSnapshot: "去年的简历" });
  const editor = mountSfc(await loadComponent("ApplicationEditorFields"), {
    references, current, modelValue: applicationFormOf(current),
  });
  t.after(editor.unmount);
  assert.equal(labels(JD)["jd-old"], "旧岗位 · 已归档");
  assert.equal(labels(RESUME)["r-gone"], "去年的简历 · 已删除");
});

test("company and role are enough to save, without any saved job or resume", async (t) => {
  const form = await createForm({ references: { jds: [], resumes: [], files: [] }, initial: undefined });
  t.after(form.unmount);
  assert.equal(form.canSubmit(), false);
  const [company, role] = form.root.byTag("input");
  company!.type("远山网络");
  role!.type("测试工程师");
  await settle();
  assert.equal(form.canSubmit(), true);
  const { jdId, resumeId, companyName, roleName } = form.review();
  assert.deepEqual([jdId, resumeId, companyName, roleName], [null, null, "远山网络", "测试工程师"]);
});

test("another chosen job replaces what the first one filled in, and nothing the user typed", async (t) => {
  const jds = [
    { id: "jd-1", title: "后端", company: "星河科技", url: "https://a.example.com/1" },
    { id: "jd-2", title: "测试", company: "远山网络", url: "https://b.example.com/2" },
  ];
  const form = await createForm({ references: { ...references, jds }, initial: { jdId: "jd-1" } });
  t.after(form.unmount);
  const filled = () => { const { companyName, roleName, targetUrl } = form.review(); return [companyName, roleName, targetUrl]; };
  assert.deepEqual(filled(), ["星河科技", "后端", "https://a.example.com/1"]);
  form.root.byTag("input")[1]!.type("高级测试");
  choose(JD, "jd-2");
  await settle();
  assert.deepEqual(filled(), ["远山网络", "高级测试", "https://b.example.com/2"]);
});

test("a referral asks for its code, and who the contact is can always be noted", async (t) => {
  const form = await createForm();
  t.after(form.unmount);
  assert.match(form.root.text, /联系人/u);
  assert.doesNotMatch(form.root.text, /内推码/u);
  choose(0, "referral");
  await settle();
  assert.match(form.root.text, /内推码/u);
});

test("a job linked to an application cannot be taken away, only replaced", async (t) => {
  const { applicationFormOf } = await import(
    "../src/desktop/renderer/src/tracker/application-form.js");
  const current = applicationRecord("app", { jdId: "jd-1" });
  const editor = mountSfc(await loadComponent("ApplicationEditorFields"), {
    references, current, modelValue: applicationFormOf(current),
  });
  t.after(editor.unmount);
  assert.equal("" in labels(JD), false);
});

test("the review names an uploaded file as a file", async (t) => {
  const proposal = {
    id: "p", kind: "create", applicationId: null, companyName: "星河科技", roleName: ROLE,
    jd: { id: "jd-1", title: ROLE }, resume: { id: "f-1", title: "张三-后端", file: true },
    previousJd: null, previousResume: null, resumeContentHashSnapshot: "a".repeat(64),
    duplicate: null, preparedAt: "2026-12-22T00:00:00.000Z",
  };
  const form = await createForm({ proposal });
  t.after(form.unmount);
  assert.match(form.root.text, /张三-后端 · 原始文件/u);
});

test("a correction shows what changes, by company, and does not present the rest as changed", async (t) => {
  const file = { id: "f-1", title: "张三-后端", file: true };
  const view = mountSfc(await loadComponent("ApplicationProposalSummary"), { proposal: {
    id: "p", kind: "relation_correction", applicationId: "app", companyName: "远山网络", roleName: ROLE,
    jd: { id: "jd-2", title: ROLE, company: "远山网络" }, resume: file,
    previousJd: { id: "jd-1", title: ROLE, company: "星河科技" }, previousResume: file,
    resumeContentHashSnapshot: "a".repeat(64), duplicate: null, preparedAt: "2026-12-22T00:00:00.000Z",
  } });
  t.after(view.unmount);
  assert.match(view.root.text, new RegExp(`${ROLE} · 星河科技 → ${ROLE} · 远山网络`, "u"));
  assert.equal(view.root.text.match(/张三-后端/gu)?.length, 1);
});

test("a resume and its kind move together when an edit meets a newer record", async () => {
  const { applicationFormOf, toUpdateInput } = await import(
    "../src/desktop/renderer/src/tracker/application-form.js");
  const { mergeApplicationUpdate, rebaseApplicationForm } = await import(
    "../src/desktop/renderer/src/tracker/application-edit.js");
  const base = applicationRecord("app", { jdId: "jd-1", resumeId: "r-1", resumeFileId: null });
  const typed = { ...applicationFormOf(base), resumeId: "", resumeFileId: "f-1" };
  const renamed = { ...base, companyName: "新名字" };
  const merged = mergeApplicationUpdate(base, toUpdateInput(typed), renamed);
  assert.deepEqual([merged?.resumeId, merged?.resumeFileId, merged?.companyName], [null, "f-1", "新名字"]);
  const rebased = rebaseApplicationForm(typed, base, renamed);
  assert.deepEqual([rebased.resumeId, rebased.resumeFileId, rebased.companyName], ["", "f-1", "新名字"]);

  const other = { ...base, resumeId: null, resumeFileId: "f-2" };
  assert.equal(mergeApplicationUpdate(base, toUpdateInput(typed), other), undefined,
    "two different resumes chosen at once are a conflict");
  const untouched = mergeApplicationUpdate(base, toUpdateInput(applicationFormOf(base)), other);
  assert.deepEqual([untouched?.resumeId, untouched?.resumeFileId], [null, "f-2"]);
});

test("an application of unknown date can be corrected without inventing one", async (t) => {
  const { applicationFormOf, toUpdateInput } = await import("../src/desktop/renderer/src/tracker/application-form.js");
  for (const appliedAt of [null, "2026-12-01T04:00:00.000Z"]) {
    const current = applicationRecord("app", { appliedAt });
    const editor = mountSfc(await loadComponent("ApplicationEditorFields"), {
      references, current, modelValue: applicationFormOf(current),
    });
    t.after(editor.unmount);
    const field = editor.root.byTag("input").find((node) => node.props.type === "datetime-local")!;
    assert.equal(field.props.required, appliedAt !== null);
    assert.equal(toUpdateInput(applicationFormOf(current)).appliedAt === null, appliedAt === null);
  }
});
