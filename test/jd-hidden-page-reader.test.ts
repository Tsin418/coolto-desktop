import assert from "node:assert/strict";
import { test } from "node:test";

import type { PageSnapshot } from "../src/browser/types.js";
import { HiddenPageReader, type HiddenPageView } from "../src/desktop/main/jd-library/hidden-page-reader.js";
import type { PageLink } from "../src/jd/page/open-page.js";

const LINK = "https://app.mokahr.com/social-recruitment/fieldmoss/1001#/job/a1";
const JOB = "数据分析师\n岗位职责\n- 负责经营指标的监控与分析\n- 搭建看板并输出周报\n任职要求\n- 熟练使用 SQL\n- 有两年以上数据分析经验";
const snapshot = (text: string, over: Partial<PageSnapshot> = {}): PageSnapshot => ({
  url: LINK, title: "招聘", metaDescription: "", ogTitle: "", ogDescription: "", text, textTruncated: false, formFields: [], headings: [], jobData: [], ...over,
});

/** A page that shows one state per look and stays with the last one. */
function pages(states: Array<PageSnapshot | { links: PageLink[]; text: string }>, over: Partial<HiddenPageView> = {}) {
  const log = { opened: 0, closed: 0, loads: [] as string[], looks: 0, most: 0, slots: [] as number[] };
  let open = 0;
  const reader = new HiddenPageReader(async (slot) => {
    log.opened += 1; log.slots.push(slot); log.most = Math.max(log.most, ++open);
    let look = 0, closed = false;
    return {
      load: (url) => { log.loads.push(url); },
      read: async () => {
        log.looks += 1;
        const state = states[Math.min(look++, states.length - 1)]!;
        return "links" in state ? { snapshot: snapshot(state.text), links: state.links } : { snapshot: state, links: [] };
      },
      busy: () => false, failed: () => undefined,
      close: () => { if (!closed) { closed = true; open -= 1; log.closed += 1; } },
      ...over,
    };
  }, { timeoutMs: 600, everyMs: 5 });
  return { reader, log };
}

test("waits until the page holds still, then reads the job and closes the page", async () => {
  const { reader, log } = pages([snapshot("加载中"), snapshot("数据分析师\n加载中"), snapshot(JOB, { headings: ["数据分析师"] })]);
  const page = await reader.read(LINK);
  assert.equal(page.title, "数据分析师");
  assert.equal(page.sourceUrl, LINK);
  assert.equal(page.required.length, 4);
  assert.deepEqual([log.opened, log.closed, log.loads], [1, 1, [LINK]]);
  assert.ok(log.looks < 10, `looked ${log.looks} times`);
});

test("a list of jobs is listed", async () => {
  const links = ["算法工程师", "产品经理", "数据分析师"].map((name, n) => ({ href: `https://app.mokahr.com/social-recruitment/fieldmoss/1001#/job/b${n + 1}`, text: name, card: `${name}\n北京`, company: "" }));
  const { reader } = pages([{ text: "全部职位\n算法工程师\n产品经理\n数据分析师", links }]);
  const page = await reader.read("https://app.mokahr.com/social-recruitment/fieldmoss/1001");
  assert.equal(page.jobs?.length, 3);
  assert.equal(page.title, "");
});

test("a sign-in or a check ends the reading and is said, not passed", async () => {
  for (const [state, words] of [
    [snapshot("请登录后查看职位详情"), /要登录后才能看/u],
    [snapshot("安全验证\n请拖动滑块完成验证"), /人机验证/u],
    [snapshot("欢迎", { url: "https://app.mokahr.com/login?next=x" }), /要登录后才能看/u],
    [snapshot("账号", { formFields: [{ label: "密码", name: "p", inputType: "password", placeholder: "", required: true }] }), /要登录后才能看/u],
  ] as const) {
    const { reader, log } = pages([state]);
    await assert.rejects(reader.read(LINK), words);
    assert.equal(log.closed, 1);
  }
});

test("a page that never shows a job keeps the words that lead to the built-in browser", async () => {
  const { reader, log } = pages([snapshot("加载中")], { busy: () => true });
  await assert.rejects(reader.read(LINK), /在浏览器里才会显示[\s\S]*内置浏览器/u);
  assert.equal(log.closed, 1);
  const hanging = pages([snapshot("x")], { read: () => new Promise(() => undefined) });
  await assert.rejects(hanging.reader.read(LINK), /内置浏览器/u);
  assert.equal(hanging.log.closed, 1);
});

test("no more than two pages are open at once, and each gets its turn", async () => {
  const { reader, log } = pages([snapshot(JOB)]);
  const read = await Promise.all([1, 2, 3, 4, 5].map(() => reader.read(LINK)));
  assert.equal(read.length, 5);
  assert.deepEqual([log.most, log.closed], [2, 5]);
});

test("cancel and quit close the pages at once, also those that wait for a turn", async () => {
  const { reader, log } = pages([snapshot("加载中")], { busy: () => true });
  const started = Date.now();
  const reads = [1, 2, 3].map(() => reader.read(LINK));
  const ended = Promise.all(reads.map((read) => assert.rejects(read, /已取消读取/u)));
  await new Promise((resolve) => setTimeout(resolve, 20));
  reader.stopAll();
  assert.equal(log.closed, 2);
  await ended;
  assert.ok(Date.now() - started < 300);
  assert.equal(log.opened, 2);
  // The next reading starts anew; after quitting none does.
  const one = reader.read(LINK, AbortSignal.timeout(20));
  await assert.rejects(one, /已取消读取/u);
  reader.dispose();
  await assert.rejects(reader.read(LINK), /已取消读取/u);
  assert.equal(log.opened, 3);
});

test("too much or no connection ends the reading with what happened", async () => {
  await assert.rejects(pages([snapshot(JOB)], { failed: () => "size" }).reader.read(LINK), /网页过大/u);
  await assert.rejects(pages([snapshot(JOB)], { failed: () => "connect" }).reader.read(LINK), /无法连接/u);
});

test("a page that crashed, closed itself or turned out to be a file is not waited for", async () => {
  const { reader, log } = pages([snapshot("加载中")], { failed: () => "gone" });
  const started = Date.now();
  await assert.rejects(reader.read(LINK), /内置浏览器/u);
  assert.ok(Date.now() - started < 300);
  assert.equal(log.closed, 1);
  // What it had shown until then counts.
  let looks = 0;
  const late = pages([snapshot(JOB)], { read: async () => { looks += 1; return { snapshot: snapshot(JOB), links: [] }; }, failed: () => looks ? "gone" : undefined });
  assert.equal((await late.reader.read(LINK)).title, "数据分析师");
});

test("a window that takes forever to open holds nothing up, and is closed when it comes after all", async () => {
  let closed = 0;
  let come!: (view: HiddenPageView) => void;
  const reader = new HiddenPageReader(() => new Promise((resolve) => { come = resolve; }), { timeoutMs: 40, everyMs: 5 }, 1);
  await assert.rejects(reader.read(LINK), /内置浏览器/u);
  come({ load: () => undefined, read: () => new Promise(() => undefined), busy: () => false, failed: () => undefined, close: () => { closed += 1; } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(closed, 1);
  // Its place is free again, and one that cannot open at all says so.
  const broken = new HiddenPageReader(async () => { throw new Error("no window"); }, { timeoutMs: 40, everyMs: 5 }, 1);
  await assert.rejects(broken.read(LINK), /no window/u);
  await assert.rejects(broken.read(LINK), /no window/u);
});
