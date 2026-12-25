import assert from "node:assert/strict";
import test from "node:test";

import { BrowserFormGuide, MAX_FORM_PAGES } from "../src/desktop/main/browser/browser-form-guide.js";
import type { FormPageFacts } from "../src/desktop/main/browser/browser-form-page.js";

const REVIEWED = { action: "accepted", acceptedCount: 3, rejectedCount: 0 } as const;
const press = (text: string, type = "button") => ({
  tagName: "BUTTON", type, typeAttribute: type, role: null, ariaLabel: "", text, value: "", name: "", id: "", testId: "",
  title: "", href: "", className: "", download: false, inForm: true,
}) as FormPageFacts["buttons"][number];
const form = (fields: string[], buttons: FormPageFacts["buttons"], more: Partial<FormPageFacts> = {}): FormPageFacts => ({
  url: "https://hr.example/apply", title: "网申", lines: [], hasPassword: false, buttons,
  fields: fields.map((name) => ({ name, type: "text" })), ...more,
});
const STEP = { steps: ["第 1 步，共 3 步"] };
const FIRST = form(["姓名", "手机", "邮箱"], [{ ...press("下一步"), ...STEP }]);
const SENDS = [{ ...press("下一步", "submit"), ...STEP }];
const LAST = form(["毕业院校", "专业"], [press("提交申请", "submit")]);

function setup(facts: FormPageFacts) {
  const asked: string[] = [];
  const state = { facts, tabId: "tab-1" as string | undefined };
  const guide = new BrowserFormGuide({
    page: () => state.tabId ? { tabId: state.tabId, contents: { getURL: () => state.facts.url } as never } : undefined,
    read: async () => state.facts,
    goOn: (intent) => asked.push(intent),
    changed: () => undefined,
  });
  return { guide, asked, state };
}

test("goes on by itself page after page, and leaves the last button to the user", async () => {
  const { guide, asked, state } = setup(FIRST);
  await guide.look();
  assert.deepEqual(guide.view(), { form: true, notice: null });
  await guide.reviewFinished(REVIEWED);
  assert.deepEqual(asked, ["press_next"]);
  assert.equal(guide.view()?.notice, "continuing");
  state.facts = LAST;
  await guide.look();
  await guide.reviewFinished(REVIEWED);
  assert.deepEqual(asked, ["press_next"], "nothing is asked of the chat when only submit is left");
  assert.equal(guide.view()?.notice, "ready");
});

test("waits for the user where pressing next would send the form, then fills the page that follows", async () => {
  const { guide, asked, state } = setup(form(["姓名", "手机", "邮箱"], SENDS));
  await guide.reviewFinished(REVIEWED);
  assert.equal(guide.view()?.notice, "next_by_hand");
  await guide.look();
  assert.deepEqual(asked, []);
  state.facts = LAST;
  await guide.look();
  await guide.look();
  assert.deepEqual(asked, ["next_page"], "asked once");
});

test("does not go on after a stopped review, on a mail, or without a page of its own", async () => {
  const stopped = setup(FIRST);
  await stopped.guide.reviewFinished({ action: "mixed", acceptedCount: 0, rejectedCount: 0 });
  assert.equal(stopped.guide.view(), null);
  const mail = setup({ ...form(["to", "subject"], [press("继续")]), url: "https://mail.example/", title: "Mail" });
  await mail.guide.reviewFinished(REVIEWED);
  const task = setup(FIRST);
  task.state.tabId = undefined;
  await task.guide.reviewFinished(REVIEWED);
  assert.deepEqual([stopped.asked, mail.asked, task.asked], [[], [], []]);
});

test("stops after many pages until the user asks again", async () => {
  const { guide, asked } = setup(FIRST);
  await guide.look();
  for (let page = 0; page < MAX_FORM_PAGES + 2; page += 1) await guide.reviewFinished(REVIEWED);
  assert.equal(asked.length, MAX_FORM_PAGES - 1);
  assert.equal(guide.view()?.notice, "limit");
  guide.begin();
  await guide.reviewFinished(REVIEWED);
  assert.equal(asked.length, MAX_FORM_PAGES);
});

test("offers to record once the page says that the application arrived, and stays closed when closed", async () => {
  const { guide, state } = setup(LAST);
  await guide.look();
  await guide.reviewFinished(REVIEWED);
  // Thanked for on another site.
  state.facts = form([], [], { url: "https://thanks.example/done", lines: ["投递成功"] });
  await guide.look();
  assert.equal(guide.view()?.notice, "sent");
  guide.dismiss();
  await guide.look();
  assert.equal(guide.view()?.notice, null);
});

test("a message after one click counts, one that was always there does not", async () => {
  const quiet = form([], [], { url: "https://zhipin.example/job/1", title: "岗位" });
  const { guide, state } = setup(quiet);
  await guide.look();
  state.facts = { ...quiet, lines: ["投递成功"] };
  await guide.look();
  assert.equal(guide.view()?.notice, "sent");
  const old = setup({ ...quiet, lines: ["投递成功"] });
  await old.guide.look();
  await old.guide.look();
  assert.equal(old.guide.view()?.notice, null);
});

test("after a finished form, the form of another job is not filled without being asked", async () => {
  const { guide, asked, state } = setup(LAST);
  await guide.look();
  await guide.reviewFinished(REVIEWED);
  assert.equal(guide.view()?.notice, "ready");
  state.facts = form([], [], { url: "https://hr.example/jobs", title: "职位" });
  for (let look = 0; look < 3; look += 1) await guide.look();
  assert.equal(guide.filledAt(), LAST.url, "the finished one can still be recorded, as the job it was filled in for");
  state.facts = { ...FIRST, url: "https://hr.example/jobs/2/apply" };
  await guide.look();
  assert.deepEqual(asked, []);
  // Back at the form that waits to be sent, a page that follows it belongs to it again.
  state.facts = LAST;
  await guide.look();
  state.facts = { ...FIRST, url: "https://hr.example/apply?step=3" };
  await guide.look();
  assert.deepEqual(asked, ["next_page"]);
});

test("a search for jobs is not the next page of the form", async () => {
  const { guide, asked, state } = setup(form(["姓名", "手机", "邮箱"], SENDS));
  await guide.reviewFinished(REVIEWED);
  state.facts = form(["搜索职位、公司", "城市"], [press("搜索", "submit")], { url: "https://hr.example/", title: "首页" });
  await guide.look();
  assert.deepEqual(asked, []);
  state.facts = form(["你为什么想加入我们"], [press("下一步", "submit")], { title: "问题" });
  await guide.look();
  assert.deepEqual(asked, ["next_page"]);
});

test("once an application is dealt with, a list of the ones sent before brings nothing up", async () => {
  const { guide, state } = setup(LAST);
  await guide.look();
  await guide.reviewFinished(REVIEWED);
  state.facts = form([], [], { url: "https://hr.example/done", lines: ["投递成功"] });
  await guide.look();
  assert.equal(guide.view()?.notice, "sent");
  guide.dismiss();
  state.facts = form([], [], { url: "https://hr.example/my-applications", lines: ["前端工程师", "投递成功"] });
  await guide.look();
  assert.equal(guide.view()?.notice, null);
});

test("on the last step a button named next is the sending one, so no further page is promised", async () => {
  const { guide, asked } = setup(form(["姓名", "手机", "邮箱"], [{ ...press("下一步"), steps: ["第 2 步，共 2 步"] }]));
  await guide.reviewFinished(REVIEWED);
  assert.deepEqual(asked, []);
  assert.deepEqual([guide.view()?.notice, guide.view()?.next?.text], ["ready", "下一步"], "the notice names the button that sends");
});

const UNSURE = form(["姓名", "手机", "邮箱"], [{ ...press("下一步"), place: "bottom" }]);

test("where the page does not say that a step follows, the user presses next and the chat goes on by itself", async () => {
  const { guide, asked, state } = setup(UNSURE);
  await guide.reviewFinished(REVIEWED);
  assert.deepEqual(guide.view(), { form: false, notice: "maybe_last", next: { text: "下一步", place: "bottom" } });
  assert.equal(guide.nextButton()?.text, "下一步");
  await guide.look();
  assert.deepEqual(asked, [], "the assistant is not asked to press it");
  state.facts = form(["毕业院校", "专业"], [press("保存并继续")]);
  await guide.look();
  await guide.look();
  assert.deepEqual(asked, ["next_page"], "asked once, without a word of the user");
  await guide.reviewFinished(REVIEWED);
  assert.equal(guide.view()?.next?.text, "保存并继续");
});

test("a next button that did send the form ends in the question to record it, also on another site", async () => {
  for (const url of ["https://hr.example/done", "https://thanks.example/done"]) {
    const { guide, asked, state } = setup(UNSURE);
    await guide.look();
    await guide.reviewFinished(REVIEWED);
    state.facts = form([], [], { url, lines: ["感谢您的投递"] });
    await guide.look();
    assert.equal(guide.view()?.notice, "sent", url);
    assert.deepEqual(asked, []);
  }
});

test("asking for next stops on another page of the site and comes back with the form", async () => {
  for (const start of [UNSURE, form(["姓名", "手机", "邮箱"], SENDS)]) {
    const { guide, asked, state } = setup(start);
    await guide.reviewFinished(REVIEWED);
    const notice = guide.view()?.notice;
    assert.ok(notice);
    state.facts = form([], [], { url: "https://hr.example/about", title: "关于我们" });
    for (let look = 0; look < 3; look += 1) await guide.look();
    assert.equal(guide.view()?.notice, null);
    assert.equal(guide.nextButton(), undefined);
    for (const other of [form(["旧密码提示", "昵称"], [], { url: "https://hr.example/settings", title: "账号设置" }),
      form(["城市", "经验"], [], { url: "https://hr.example/jobs", title: "职位", listsJobs: true })]) {
      state.facts = other;
      await guide.look();
    }
    assert.deepEqual(asked, [], "settings and filters are not the next page");
    // The form of another job on the same site is not the next page either.
    state.facts = form(["毕业院校", "专业"], [press("提交申请")], { url: "https://hr.example/jobs/2/apply" });
    await guide.look();
    assert.deepEqual(asked, []);
    state.facts = start;
    await guide.look();
    assert.equal(guide.view()?.notice, notice);
  }
});

test("a page to read between two pages of the form does not end the waiting", async () => {
  const { guide, asked, state } = setup(UNSURE);
  await guide.reviewFinished(REVIEWED);
  state.facts = form([], [{ ...press("继续"), around: { typed: 0, chosen: 0, gone: false, turns: "" } }], { url: "https://hr.example/notice", title: "填写须知" });
  for (let look = 0; look < 5; look += 1) await guide.look();
  state.facts = form(["毕业院校", "专业"], [press("提交申请")], { url: "https://hr.example/education" });
  await guide.look();
  assert.deepEqual(asked, ["next_page"]);
});

test("a page that only shows the answers once more is the last one", async () => {
  const { guide, asked, state } = setup(UNSURE);
  await guide.reviewFinished(REVIEWED);
  state.facts = form([], [press("提交申请")], { url: "https://hr.example/check", lines: ["请核对你的申请信息"] });
  await guide.look();
  assert.equal(guide.view()?.notice, "ready");
  assert.equal(guide.filledAt(), "https://hr.example/check");
  assert.deepEqual(asked, []);
});

test("a page with nothing to fill in is waited on as well when next is refused there", async () => {
  const { guide, asked, state } = setup(UNSURE);
  await guide.nextLeftToUser();
  await guide.nextLeftToUser();
  assert.equal(guide.view()?.notice, "maybe_last");
  state.facts = form(["毕业院校", "专业"], [press("提交申请", "submit")]);
  await guide.look();
  assert.deepEqual(asked, ["next_page"]);
  const sure = setup(FIRST);
  await sure.guide.nextLeftToUser();
  assert.equal(sure.guide.view()?.notice, null, "the assistant may press this one");
});

test("a page with something left for the user is not called finished without saying so", async () => {
  const { guide } = setup(LAST);
  await guide.reviewFinished({ ...REVIEWED, left: { count: 2, names: ["出生日期"] } });
  assert.equal(guide.view()?.notice, "ready");
  assert.deepEqual(guide.view()?.left, { count: 2, names: ["出生日期"] });
});

test("without a model nobody is asked to press next", async () => {
  const asked: string[] = [];
  const guide = new BrowserFormGuide({
    page: () => ({ tabId: "t", contents: { getURL: () => FIRST.url } as never }),
    read: async () => FIRST, goOn: (intent) => asked.push(intent), changed: () => undefined, local: () => true,
  });
  await guide.reviewFinished(REVIEWED);
  assert.deepEqual([asked, guide.view()?.notice, guide.view()?.local], [[], "next_by_hand", undefined]);
});
