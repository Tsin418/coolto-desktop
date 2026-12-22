import assert from "node:assert/strict";
import test from "node:test";

import { nextTick, ref, watch } from "vue";

import { projectJobRepository } from "../src/job-assets/repository-projection.js";
import { emptyJdForm, fillFromText, jdFormOf, requirementCount, toJdFormInput } from
  "../src/desktop/renderer/src/job-assets/jd-form.js";
import { filterJds, filterResumes } from "../src/desktop/renderer/src/job-assets/job-repository-filter.js";
import { jobOptionLabel, resumeOptionLabel, resumeTargetLabel } from
  "../src/desktop/renderer/src/job-assets/job-repository-labels.js";
import { repositoryJd, repositoryResume } from "./support/job-repository-fixture.js";

const jd = (id: string, value: Record<string, unknown>) => ({ ...repositoryJd(id), ...value });
const jobs = () => projectJobRepository({
  jds: [
    jd("a", { title: "后端工程师", company: "蓝鲸科技", location: "深圳", createdAt: "2026-01-03T00:00:00.000Z", updatedAt: "2026-01-03T00:00:00.000Z" }),
    jd("b", { title: "后端工程师", company: "青云智联", location: "上海", createdAt: "2026-01-02T00:00:00.000Z", updatedAt: "2026-01-09T00:00:00.000Z" }),
    jd("c", { title: "算法工程师", company: null, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }),
    jd("d", { title: "后端工程师", company: "旧公司", status: "archived" }),
  ] as never,
  resumes: [repositoryResume("r1", "a"), repositoryResume("r2", null)] as never,
  applications: [],
});
const ids = (items: ReturnType<typeof filterJds>) => items.map((item) => item.id);

// The desktop bridge is read when this module loads; bundler paths keep it out of the Node program.
(globalThis as { window?: unknown }).window = { coolto: {} };
const maintenanceModule = "../src/desktop/renderer/src/job-assets/use-resume-maintenance.js";
const { applyResumeChange } = await import(maintenanceModule) as {
  applyResumeChange(workspace: never, change: Record<string, unknown>): Promise<void>;
};

test("archived jobs are put away until their filter is chosen", () => {
  assert.deepEqual(ids(filterJds(jobs().jds, "", "")), ["b", "a", "c"]);
  assert.deepEqual(ids(filterJds(jobs().jds, "", "archived")), ["d"]);
  assert.deepEqual(ids(filterJds(jobs().jds, "旧公司", "")), []);
});

test("jobs are found by company, place and several words, and sorted as asked", () => {
  const { jds } = jobs();
  assert.deepEqual(ids(filterJds(jds, "青云 后端", "")), ["b"]);
  assert.deepEqual(ids(filterJds(jds, "深圳", "")), ["a"]);
  assert.deepEqual(ids(filterJds(jds, "", "", "added")), ["a", "b", "c"]);
  assert.deepEqual(ids(filterJds(jds, "", "", "company")), ["a", "b", "c"]);
  assert.deepEqual(ids(filterJds(jds, "", "", "title")), ["a", "b", "c"]);
});

test("a job and the resumes made for it always name the company", () => {
  const { resumes } = jobs();
  assert.equal(jobOptionLabel({ title: "后端工程师", company: "蓝鲸科技" }), "后端工程师 · 蓝鲸科技");
  assert.equal(jobOptionLabel({ title: "蓝鲸科技后端", company: "蓝鲸科技" }), "蓝鲸科技后端");
  assert.deepEqual(resumes.map(resumeTargetLabel), ["后端工程师 · 蓝鲸科技", "通用简历"]);
  assert.equal(filterResumes(resumes, "蓝鲸", "").length, 1);
  assert.equal(resumeOptionLabel({ id: "r", title: "后端工程师", targetJdTitle: "后端工程师", targetJdCompany: "蓝鲸科技" }),
    "后端工程师 · 针对性简历 · 蓝鲸科技");
});

test("pasted text fills the fields and never overwrites what was typed", () => {
  const rawText = "公司：蓝鲸科技\n岗位名称：后端工程师\n工作地点：深圳\n任职要求：\n1. 熟悉 Go\n2. 熟悉 MySQL\n加分项：\n1. 开源经验";
  const typed = { ...emptyJdForm(), rawText, company: "我写的公司" };
  const form = fillFromText(typed, new Set(["company"]));
  assert.deepEqual([form.title, form.company, form.location], ["后端工程师", "我写的公司", "深圳"]);
  assert.deepEqual([form.required, form.preferred, requirementCount(form)], ["熟悉 Go\n熟悉 MySQL", "开源经验", 3]);
  assert.deepEqual(toJdFormInput(form).required, ["熟悉 Go", "熟悉 MySQL"]);
  // Pasting other text replaces what only the first text had filled in.
  assert.deepEqual([fillFromText({ ...form, rawText: "招前端" }, new Set(["company"])).title], [""]);
});

test("a saved job opens in the form with every requirement in its list", () => {
  const { jds } = projectJobRepository({
    jds: [jd("a", { location: "深圳", requirements: [
      { id: "1", text: "熟悉 Go", importance: "high", v2Importance: "must_have", category: "x", keywords: [] },
      { id: "2", text: "开源经验", importance: "medium", v2Importance: "preferred", category: "x", keywords: [] },
    ] })] as never, resumes: [], applications: [],
  });
  const form = jdFormOf(jds[0]!);
  assert.deepEqual([form.required, form.preferred, form.location], ["熟悉 Go", "开源经验", "深圳"]);
});

// The app opens the chat whenever another draft becomes the open one; a new name is no reason to.
test("renaming the open resume updates it in place and leaves the page as it is", async () => {
  const activeDraft = ref({ artifactId: "a-1", title: "旧名称", revision: 3 });
  let opened = 0; let listed = 0;
  watch(() => activeDraft.value, () => { opened += 1; });
  await applyResumeChange({
    activeDraft, clear: () => assert.fail("nothing was deleted"), loadDrafts: async () => { listed += 1; },
  } as never, { kind: "renamed", artifactId: "a-1", entryId: "local:a-1", title: "新名称" });
  await nextTick();
  assert.equal(activeDraft.value.title, "新名称");
  assert.deepEqual([opened, listed], [0, 1]);
});
