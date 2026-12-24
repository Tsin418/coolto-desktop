import assert from "node:assert/strict";
import test from "node:test";

import type { JdRecord } from "../src/api/types.js";
import { formInstruction } from "../src/browser/form-instructions.js";
import { nextBrowserPageHandoffNavigation } from "../src/browser/browser-agent-task-navigation.js";
import { jobOfTrail, resumeForJob } from "../src/desktop/main/browser/browser-current-job.js";
import { jobLookup } from "../src/desktop/main/browser/browser-jobs-ipc.js";

const job = (id: string, sourceUrl: string | null) => ({ id, title: `Job ${id}`, company: "Acme", sourceUrl }) as JdRecord;
const resume = (id: string, jdId: string, updatedAt: string, status = "ready") => ({
  id, title: `Resume ${id}`, jdId, updatedAt, status,
});

test("the saved job of a form is the one the user came from", () => {
  const saved = [job("a", "https://boards.example/acme/jobs/4012345"), job("b", "https://boards.example/acme/jobs/4099999")];
  assert.equal(jobOfTrail(["https://boards.example/acme/jobs/4099999/apply"], saved)?.id, "b");
  assert.equal(jobOfTrail(["https://careers.example/apply?gh_jid=4012345"], saved)?.id, "a");
  assert.equal(jobOfTrail(["https://hr.example/form", "https://boards.example/acme/jobs/4012345"], saved)?.id, "a");
  assert.equal(jobOfTrail(["https://hr.example/form", "https://boards.example/acme"], saved), undefined);
  assert.equal(jobOfTrail(["https://hr.example/form"], [job("c", null)]), undefined);
});

test("its latest resume is taken, never an archived one", async () => {
  const resumes = [resume("old", "a", "2026-01-01"), resume("new", "a", "2026-02-01"), resume("gone", "a", "2026-03-01", "archived"), resume("else", "b", "2026-04-01")];
  assert.deepEqual(resumeForJob("a", resumes), { id: "new", title: "Resume new" });
  assert.equal(resumeForJob("c", resumes), undefined);
  const lookup = jobLookup(async () => ({
    jds: { listJds: async () => ({ items: [job("a", "https://x.example/jobs/7654321")] }) } as never,
    resumes: { listResumes: async () => { throw new Error("locked"); } },
  }));
  assert.deepEqual(await lookup(["https://x.example/jobs/7654321/apply"]),
    { jdId: "a", title: "Job a", company: "Acme", url: "https://x.example/jobs/7654321" });
});

test("the chat is told about the page, the job and the resume, and that the user submits", () => {
  const navigation = nextBrowserPageHandoffNavigation(undefined, {
    title: "网申", url: "https://hr.example/apply", intent: "fill_form",
    job: { title: "前端工程师", company: "Acme", resumeTitle: "前端简历", secret: "x" },
  });
  assert.deepEqual(navigation?.page.job, { title: "前端工程师", company: "Acme", resumeTitle: "前端简历" });
  const format = (text: string, values: Record<string, string>) => text.replace(/\{(\w+)\}/gu, (_all, key: string) => values[key] ?? "");
  const text = formInstruction(navigation!.page, "fill_form", "网申", format);
  for (const part of ["https://hr.example/apply", "前端工程师 · Acme", "“前端简历”", "提交由我自己点"]) assert.ok(text.includes(part), part);
  const next = formInstruction(navigation!.page, "press_next", "网申", format);
  assert.ok(next.includes("下一步") && !next.includes("前端简历"));
});
