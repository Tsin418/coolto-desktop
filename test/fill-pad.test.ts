import assert from "node:assert/strict";
import test from "node:test";

import type { BrowserWindow, IpcMain } from "electron";

import { answersForPage } from "../src/apply/answers-for-page.js";
import { PAD_SIZE, padBounds } from "../src/desktop/main/fill-pad/fill-pad-bounds.js";
import { registerFillPadIpc } from "../src/desktop/main/fill-pad/fill-pad-ipc.js";
import { formatDate } from "../src/fill-pad/date-styles.js";
import { plainText } from "../src/fill-pad/plain-text.js";
import { PAD_JOB, padSetup } from "./support/fill-pad-setup.js";

const screen = { x: 0, y: 0, width: 1920, height: 1040 };

test("the window opens beside the right edge the first time and keeps its place afterwards", () => {
  assert.deepEqual(padBounds(undefined, [screen]),
    { x: 1920 - PAD_SIZE.width - 16, y: 220, width: PAD_SIZE.width, height: PAD_SIZE.height });
  const kept = { x: 100, y: 50, width: 380, height: 700 };
  assert.deepEqual(padBounds(kept, [screen]), kept);
  const second = { x: 1920, y: 0, width: 1280, height: 1000 };
  assert.deepEqual(padBounds({ ...kept, x: 2400 }, [screen, second]), { ...kept, x: 2400 });
});

test("a window left on a screen that is gone comes back into view", () => {
  const back = padBounds({ x: 2400, y: 300, width: 380, height: 700 }, [screen]);
  assert.ok(back.x >= 0 && back.x + back.width <= 1920 && back.y >= 0 && back.y + back.height <= 1040);
  // Half beyond the edge, and taller than a smaller screen.
  const small = { x: 0, y: 0, width: 1024, height: 600 };
  assert.deepEqual(padBounds({ x: 900, y: 10, width: 340, height: 900 }, [small]), { x: 684, y: 0, width: 340, height: 600 });
  // The title bar above the screen could not be taken hold of.
  assert.ok(padBounds({ x: 100, y: -500, width: 340, height: 600 }, [screen]).y >= 0);
});

test("dates are written the ways forms ask for", () => {
  assert.deepEqual(["dash", "dot", "slash", "chinese", "month_first", "english"].map((style) =>
    formatDate("2022-09", style as never)), ["2022-09", "2022.09", "2022/09", "2022年9月", "09/2022", "Sep 2022"]);
  assert.equal(formatDate("2022-09-05", "english"), "Sep 5, 2022");
  assert.equal(formatDate("2022-09-05", "chinese"), "2022年9月5日");
  assert.equal(formatDate("present", "dot"), "至今");
  assert.equal(formatDate("present", "english"), "Present");
});

test("descriptions are copied without Markdown marks", () => {
  assert.equal(plainText("## 项目\n\n\n\n- **负责** `API`，见 [主页](https://example.com)\n- 2 * 3"),
    "项目\n\n- 负责 API，见 主页 https://example.com\n- 2 * 3");
  assert.equal(plainText("__负责__ 表 user__id__map 和 order__no，传 **kwargs"), "负责 表 user__id__map 和 order__no，传 **kwargs");
  const start = performance.now();
  plainText("**a ".repeat(25_000));
  assert.ok(performance.now() - start < 1000, "a long text without an end mark does not hold up the app");
});

test("answers for one site are not offered on another", () => {
  const answers = [{ id: "a" }, { id: "b", siteScope: ["acme.test"] }, { id: "c", expired: true as const }];
  assert.deepEqual(answersForPage(answers, "https://jobs.acme.test/1").map(({ id }) => id), ["a", "b"]);
  assert.deepEqual(answersForPage(answers, "https://other.test").map(({ id }) => id), ["a"]);
  assert.deepEqual(answersForPage(answers, null).map(({ id }) => id), ["a"]);
});

test("the window lists what is saved, leaves out what is empty and reads again after a change", async () => {
  const { service, profile } = padSetup();
  service.setJob({ jdId: "jd-1", way: "web" });
  const view = await service.view();
  assert.equal(view.job?.title, "后端实习生");
  assert.deepEqual(view.job?.items.map(({ id }) => id), ["job:jd-1:company", "job:jd-1:role", "job:jd-1:message"]);
  const [contact, education, work] = view.sections;
  assert.deepEqual(contact!.groups[0]!.items.map(({ id }) => id), ["profile:name", "profile:phone", "profile:email"]);
  assert.deepEqual(contact!.missing?.fields, ["所在城市"]);
  assert.deepEqual(education!.groups[0]!.items.map(({ label }) => label), ["学校", "专业", "学历", "开始时间", "结束时间", "描述"]);
  assert.equal(work!.missing?.page, "experiences");
  assert.equal(view.otherSiteAnswers, 1);
  profile.location = "杭州";
  assert.ok((await service.view()).sections[0]!.groups[0]!.items.some(({ id }) => id === "profile:city"));
});

test("copying writes only what is listed, dates in the chosen way, and covered answers stay covered", async () => {
  const { service, written } = padSetup();
  const view = await service.view();
  await service.copy("experience:e1:start", "dot");
  await service.copy("experience:e1:description", "dot");
  await service.copy("answer:a2", "dot");
  assert.deepEqual(written, ["2021.09", "主修课程", "浙江"]);
  const covered = view.answers.find(({ id }) => id === "answer:a2")!;
  assert.equal(covered.value, undefined);
  assert.equal(covered.search, "籍贯");
  assert.ok(!JSON.stringify(view).includes("浙江"));
  assert.equal(await service.reveal("answer:a2"), "浙江");
  await assert.rejects(service.copy("answer:a3", "dot"), /已经改过/u);
  service.clear();
  await assert.rejects(service.reveal("answer:a2"));
  assert.equal((await service.view()).job, undefined);
});

test("one record for a double click, a question before a second one, and it can be taken back", async () => {
  const { service, created, applications, told } = padSetup();
  service.setJob({ jdId: "jd-1", way: "web" });
  const [first, second] = await Promise.all([
    service.record({ jdId: "jd-1", again: false }), service.record({ jdId: "jd-1", again: false }),
  ]);
  assert.deepEqual([first.status, second.status], ["recorded", "recorded"]);
  assert.equal(created.length, 1);
  assert.equal(created[0]!.deliveryMethod, "form_fill");
  assert.equal(created[0]!.companyName, "星河科技");
  assert.deepEqual(told, [{ jdId: "jd-1", applicationId: "app-1", name: "星河科技 · 后端实习生" }]);
  assert.equal((await service.view()).recorded?.name, "星河科技 · 后端实习生");
  await service.undo();
  await service.undo();
  assert.equal(applications.length, 0);
  assert.equal((await service.view()).recorded?.undone, true);
  assert.deepEqual(told.at(-1), { jdId: "jd-1", applicationId: "app-1", name: "星河科技 · 后端实习生", undone: true });
  // Recorded elsewhere meanwhile: a second one is asked about.
  applications.push({ id: "other", jdId: "jd-1", updatedAt: "t0", createdAt: "t0", appliedAt: "t0" });
  assert.deepEqual(await service.record({ jdId: "jd-1", again: false }), { status: "repeated", date: "t0" });
  assert.equal((await service.record({ jdId: "jd-1", again: true })).status, "recorded");
  // Changed since: the undo does not throw the change away.
  applications.at(-1)!.updatedAt = "t2";
  await assert.rejects(service.undo(), /改过了/u);
});

test("a job without a company asks for it, and a record never goes to another job than the one shown", async () => {
  const { service, created } = padSetup({ jobs: [{ ...PAD_JOB, company: "" }] });
  service.setJob({ jdId: "jd-1" });
  assert.deepEqual(await service.record({ jdId: "jd-1", again: false }), { status: "company" });
  assert.equal((await service.record({ jdId: "jd-1", again: false, company: " 甲公司 " })).status, "recorded");
  assert.equal(created[0]!.companyName, "甲公司");
  await assert.rejects(service.record({ jdId: "jd-2", again: false }), /岗位已经换了/u);
});

test("only the two windows are answered, each for its own requests and with checked arguments", async () => {
  const handlers = new Map<string, (event: unknown, value?: unknown) => unknown>();
  const ipc = { handle: (channel: string, handler: never) => handlers.set(channel, handler) } as unknown as IpcMain;
  const frame = {};
  const contents = (sent: string[] = []) => ({ mainFrame: frame, send: (channel: string) => sent.push(channel) });
  const sent: string[] = [];
  const main = { webContents: contents(sent), isDestroyed: () => false, isMinimized: () => false, show() {}, focus() {} };
  const own = contents();
  const calls: unknown[] = [];
  let open = false;
  const pad = {
    get isOpen() { return open; }, open: () => { open = true; }, close: () => { open = false; },
    changed: () => calls.push("changed"), owns: (sender: unknown) => open && sender === own,
  };
  const service = {
    setJob: (job: unknown) => calls.push(job), view: () => "view", copy: (id: string) => calls.push(id),
    record: (input: unknown) => input,
  } as never;
  registerFillPadIpc(ipc, main as unknown as BrowserWindow, pad, service);
  const call = (channel: string, sender: object, value?: unknown, senderFrame: object = frame) =>
    async () => handlers.get(channel)!({ sender, senderFrame }, value);

  await call("fill-pad:follow", main.webContents, { jdId: "jd-1" })();
  assert.deepEqual(calls, [], "a closed window is not told");
  await assert.rejects(call("fill-pad:get", own), /请求无效/u);
  await assert.rejects(call("fill-pad:open", {}), /请求无效/u);
  await assert.rejects(call("fill-pad:open", main.webContents, { jdId: "jd-1" }, {}), /请求无效/u);
  await assert.rejects(call("fill-pad:open", main.webContents, { jdId: "../x" }));
  await assert.rejects(call("fill-pad:open", main.webContents, { jdId: "jd-1", path: "C:/" }));
  await call("fill-pad:open", main.webContents, { jdId: "jd-1", way: "web", carried: { way: "referral" } })();
  assert.deepEqual(calls, [{ jdId: "jd-1", way: "web", carried: { way: "referral" } }]);
  assert.equal(await call("fill-pad:get", own)(), "view");
  await assert.rejects(call("fill-pad:get", main.webContents), /请求无效/u);
  await assert.rejects(call("fill-pad:open", own), /请求无效/u);
  await assert.rejects(call("fill-pad:copy", own, { id: "x".repeat(201), dateStyle: "dot" }), /请求无效/u);
  await assert.rejects(call("fill-pad:copy", own, { id: "a", dateStyle: "roman" }), /请求无效/u);
  await assert.rejects(call("fill-pad:copy-resume", own), /请求无效/u);
  await assert.rejects(call("fill-pad:copy-resume", main.webContents, "jd-1"), /请求无效/u);
  await assert.rejects(call("fill-pad:record", own, { jdId: "jd-1", again: "yes" }), /请求无效/u);
  await assert.rejects(call("fill-pad:show-page", own, "settings"), /请求无效/u);
  await call("fill-pad:show-page", own, "profile")();
  assert.deepEqual(sent, ["fill-pad:show-page"]);
  await call("fill-pad:close", own)();
  assert.equal(open, false);
});
