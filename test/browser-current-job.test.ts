import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";

import type { JdRecord } from "../src/api/types.js";
import { formInstruction } from "../src/browser/form-instructions.js";
import { nextBrowserPageHandoffNavigation } from "../src/browser/browser-agent-task-navigation.js";
import { addressTyped, pageTrail, resumeForJob } from "../src/desktop/main/browser/browser-current-job.js";
import { jobLookup } from "../src/desktop/main/browser/browser-jobs-ipc.js";

const job = (id: string, sourceUrl: string | null) => ({ id, title: `Job ${id}`, company: "Acme", sourceUrl }) as JdRecord;
const resume = (id: string, jdId: string, updatedAt: string, status = "ready") => ({
  id, title: `Resume ${id}`, jdId, updatedAt, status,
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

test("an address the user typed starts the way to a form anew", () => {
  const tab = history("https://a.example/job/4");
  tab.type("https://a.example/apply/7");
  assert.deepEqual(pageTrail(tab.contents, ["https://a.example/list"]), ["https://a.example/apply/7"]);
  tab.go(-1);
  assert.deepEqual(pageTrail(tab.contents), ["https://a.example/job/4"], "back before it");
  tab.go(1);
  assert.deepEqual(pageTrail(tab.contents, ["https://a.example/list"]), ["https://a.example/apply/7"], "and forward to it");
});

test("after stepping back from a typed address, the links of the page lead to the form again", () => {
  const list = "https://a.example/list", job = "https://a.example/job/5", form = "https://a.example/apply/5";
  for (const how of ["link", "script"] as const) {
    const tab = history(job);
    tab.type("https://b.example/news");
    tab.go(-1);
    tab[how](form);
    assert.deepEqual(pageTrail(tab.contents, [list]), [form, job, list], how);
    tab.link("https://a.example/thanks");
    assert.deepEqual(pageTrail(tab.contents, [list]), ["https://a.example/thanks", form, job, list], how);
  }
  const twice = history(job);
  twice.type("https://b.example/one");
  twice.type("https://b.example/two");
  twice.go(-1);
  assert.deepEqual(pageTrail(twice.contents, [list]), ["https://b.example/one"], "the first typed one counts again");
  twice.go(-1);
  twice.link(form);
  assert.deepEqual(pageTrail(twice.contents, [list]), [form, job, list]);
});

test("a page that moves on by itself, or a link that was stopped, does not join a typed address to the page before", () => {
  const tab = history("https://a.example/job/5");
  tab.type("https://b.example/short");
  tab.replace("https://b.example/apply/9");
  assert.deepEqual(pageTrail(tab.contents), ["https://b.example/apply/9"]);
  tab.go(-1);
  tab.stopped();
  tab.go(1);
  assert.deepEqual(pageTrail(tab.contents), ["https://b.example/apply/9"]);
  const pressed = history("https://a.example/job/5");
  pressed.stopped();
  pressed.type("https://b.example/apply/9");
  assert.deepEqual(pageTrail(pressed.contents), ["https://b.example/apply/9"]);
});

/** A tab as Electron tells of it: the history, and the events a link, a script or a typed address sends. */
function history(first: string) {
  const on = new EventEmitter();
  let entries = [{ url: first }];
  let at = 0;
  const contents = Object.assign(on, { isDestroyed: () => false, navigationHistory: { getAllEntries: () => entries, getActiveIndex: () => at } }) as never;
  const open = (url: string): void => { entries = [...entries.slice(0, at + 1), { url }]; at += 1; };
  return {
    contents,
    type(url: string): void { addressTyped(contents); open(url); on.emit("did-navigate"); },
    link(url: string): void { on.emit("will-navigate"); open(url); on.emit("did-navigate"); },
    script(url: string): void { open(url); on.emit("did-navigate-in-page", {}, url, true); },
    replace(url: string): void { on.emit("will-navigate"); entries[at] = { url }; on.emit("did-navigate"); },
    stopped(): void { on.emit("will-navigate"); },
    go(steps: number): void { at += steps; on.emit("did-navigate"); },
  };
}
