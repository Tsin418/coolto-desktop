import assert from "node:assert/strict";
import test from "node:test";

import { BrowserFormGuide } from "../src/desktop/main/browser/browser-form-guide.js";
import { jobIdsOf, namesAnotherJob } from "../src/desktop/main/browser/browser-form-other.js";
import type { FormPageFacts } from "../src/desktop/main/browser/browser-form-page.js";

const REVIEWED = { action: "accepted", acceptedCount: 3, rejectedCount: 0 } as const;
const SEND_OR_NEXT = [{
  tagName: "BUTTON", type: "submit", typeAttribute: "submit", role: null, ariaLabel: "", text: "下一步", value: "", name: "",
  id: "", testId: "", title: "", href: "", className: "", download: false, inForm: true, steps: ["第 1 步，共 3 步"],
}] as FormPageFacts["buttons"];
const form = (url: string, fields: string[]): FormPageFacts => ({
  url, title: "网申", lines: [], hasPassword: false, buttons: SEND_OR_NEXT, fields: fields.map((name) => ({ name, type: "text" })),
});
const CONTACT = ["姓名", "手机", "邮箱"];
const EDUCATION = ["毕业院校", "专业", "学历"];

async function filled(url = "https://hr.example/apply?jobId=1") {
  const asked: string[] = [];
  const state = { facts: form(url, CONTACT) };
  const guide = new BrowserFormGuide({
    page: () => ({ tabId: "tab-1", contents: { getURL: () => state.facts.url } as never }),
    read: async () => state.facts, goOn: (intent) => asked.push(intent), changed: () => undefined,
  });
  await guide.reviewFinished(REVIEWED);
  return { guide, asked, state };
}

test("the next page of the same job is still filled by itself", async () => {
  const { guide, asked, state } = await filled();
  state.facts = form("https://hr.example/apply/2?jobId=1", EDUCATION);
  await guide.look();
  assert.deepEqual(asked, ["next_page"]);
});

test("the form of another job is asked about, not filled", async () => {
  const { guide, asked, state } = await filled();
  state.facts = form("https://hr.example/apply?jobId=2", EDUCATION);
  await guide.look();
  await guide.look();
  assert.deepEqual(asked, []);
  assert.equal(guide.view()?.notice, "other_form");
  guide.begin();
  assert.equal(guide.view()?.notice, null);
});

test("an address typed by the user is not taken for the next page", async () => {
  const { guide, asked, state } = await filled("https://hr.example/apply/first");
  guide.userWentElsewhere();
  state.facts = form("https://hr.example/apply/second", CONTACT);
  await guide.look();
  assert.deepEqual(asked, []);
  assert.equal(guide.view()?.notice, "other_form");
});

test("a later page that asks what the first one asked starts another form", async () => {
  const { guide, asked, state } = await filled("https://hr.example/apply");
  state.facts = form("https://hr.example/apply/2", EDUCATION);
  await guide.look();
  await guide.reviewFinished(REVIEWED);
  state.facts = form("https://hr.example/other", CONTACT);
  await guide.look();
  assert.deepEqual(asked, ["next_page"]);
  assert.equal(guide.view()?.notice, "other_form");
});

test("job numbers are read from the query, the path and behind the hash", () => {
  assert.deepEqual([...jobIdsOf("https://a.example/jobs/123/apply")], [["path", "123"]]);
  assert.deepEqual([...jobIdsOf("https://a.example/#/apply?positionId=9")], [["positionid", "9"]]);
  assert.equal(namesAnotherJob("https://a.example/apply?job_id=1", "https://a.example/apply?jobid=2"), true);
  assert.equal(namesAnotherJob("https://a.example/apply?step=1", "https://a.example/apply?step=2"), false);
  assert.equal(namesAnotherJob("https://a.example/jobs/1/apply", "https://a.example/apply/confirm"), false);
});

test("a typed page that only may follow the form is asked about too", async () => {
  const { guide, asked, state } = await filled("https://hr.example/apply/first");
  guide.userWentElsewhere();
  state.facts = { ...form("https://hr.example/second", ["推荐理由"]), buttons: [], title: "补充信息" };
  await guide.look();
  assert.deepEqual(asked, []);
});
