import assert from "node:assert/strict";
import test from "node:test";

import { projectJobRepository } from "../src/job-assets/repository-projection.js";
import type { ApplicationRecord } from "../src/tracker/types.js";
import {
  repositoryApplication,
  repositoryJd,
  repositoryResume,
} from "./support/job-repository-fixture.js";
import { loadComponent, mountSfc, registerSfc } from "./support/tracker-sfc.js";

registerSfc(["JobRepositoryAssetList"]);

function application(id: string, changes: Partial<ApplicationRecord>): ApplicationRecord {
  return { ...repositoryApplication(id, "a", "resume-a"), ...changes };
}

// The job page counts these references as "N 份关联简历" and labels each one "实际使用".
test("an application recorded without a resume does not count as a related resume", () => {
  const snapshot = projectJobRepository({
    jds: [repositoryJd("a")], resumes: [],
    applications: [
      application("app-1", { resumeId: null, resumeTitleSnapshot: null }),
      application("app-2", { resumeId: null, resumeTitleSnapshot: "  " }),
    ],
  });
  assert.deepEqual(snapshot.jds[0]!.otherUsedResumes, []);
  assert.equal(snapshot.jds[0]!.applicationSummary.total, 2, "the applications themselves still count");
});

test("an application recorded without a job description does not count as a related job", () => {
  const snapshot = projectJobRepository({
    jds: [], resumes: [repositoryResume("resume-a", null)],
    applications: [application("app-1", { jdId: null, jdTitleSnapshot: null })],
  });
  assert.deepEqual(snapshot.resumes[0]!.appliedJds, []);
  assert.equal(snapshot.resumes[0]!.applicationSummary.total, 1);
});

test("an unlinked application that names its resume or job still shows that name", () => {
  const snapshot = projectJobRepository({
    jds: [repositoryJd("a")], resumes: [repositoryResume("resume-b", null)],
    applications: [
      application("app-1", { resumeId: null, resumeTitleSnapshot: "手写简历" }),
      application("app-2", { jdId: null, jdTitleSnapshot: "前端工程师", resumeId: "resume-b" }),
      application("app-3", { resumeId: "gone", resumeTitleSnapshot: " " }),
    ],
  });
  assert.deepEqual(snapshot.jds[0]!.otherUsedResumes.map((item) => item.title).sort(),
    ["引用 Resume 已缺失", "手写简历"].sort());
  assert.deepEqual(snapshot.resumes[0]!.appliedJds.map((item) => item.title), ["前端工程师"]);
});

test("the list counts a resume that was sent, as the job page does", async () => {
  const { jds } = projectJobRepository({
    jds: [repositoryJd("a")], resumes: [],
    applications: [application("app-1", { resumeId: null, resumeTitleSnapshot: "我的原始简历" })],
  });
  const { root, unmount } = mountSfc(await loadComponent("JobRepositoryAssetList"), {
    view: "jobs", jds, resumes: [], deliveryResumeFiles: [], selectedId: undefined,
  });
  assert.match(root.text, /1 份关联简历/u);
  unmount();
});

test("the tracker names the job it is filtered by with its company", async () => {
  const module = "../src/desktop/renderer/src/job-assets/job-repository-tracker-target.js";
  const { jdTrackerTarget } = await import(module) as { jdTrackerTarget(jd: unknown): { title: string } };
  const { jds } = projectJobRepository({
    jds: [{ ...repositoryJd("a"), title: "后端开发工程师", company: "星河科技" }], resumes: [], applications: [],
  });
  assert.equal(jdTrackerTarget(jds[0]).title, "后端开发工程师 · 星河科技");
});
