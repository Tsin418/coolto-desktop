import assert from "node:assert/strict";
import test from "node:test";
import { pathToFileURL } from "node:url";

import type { NoticeUndoResult } from "../src/desktop/shared/types.js";
import { setLocale } from "../src/desktop/renderer/src/i18n/locale.js";

import "./support/tracker-sfc.js";

// Loaded by address: the renderer is type-checked with its own settings.
const renderer = (file: string) => import(pathToFileURL(`${process.cwd()}/src/desktop/renderer/src/${file}`).href);
const { useNoticeUndo } = await renderer("mail/use-notice-undo.ts");
const calendarFile = await renderer("tracker/calendar-export.ts");

const SAVED = { applicationId: "a1", companyName: "星河科技", roleName: "数据分析师", undoId: "u1" };

type Links = { before?: string[]; now?: string[]; since?: string[] };
/** `links`: the events of the system calendar when the notice was saved, at the undo, and those written in between. */
function api(answer: () => NoticeUndoResult | Error | Promise<NoticeUndoResult>, links: Links = {}, interviews: object[] = []) {
  let asked = 0;
  const calls: string[] = [];
  return {
    calls,
    api: {
      mailboxes: { undoNotice: async (id: string, mail?: string) => {
        calls.push(`undo ${id} ${mail ?? "-"}`);
        const result = await answer();
        if (result instanceof Error) throw result;
        return result;
      } },
      calendar: { linkedInterviews: async (_id: string, since?: string) =>
        (since ? links.since : asked++ ? links.now : links.before) ?? [] },
      tracker: { detail: async () => ({ interviews }) },
    } as never,
  };
}
const undone = (over: Partial<Extract<NoticeUndoResult, { status: "undone" }>> = {}): NoticeUndoResult =>
  ({ status: "undone", applicationId: "a1", removed: [], restored: [], revived: [], ...over });

test("a saved notice offers 撤销, and a mail goes back on the list", async () => {
  const notice = useNoticeUndo();
  const value = api(() => undone());
  notice.offer(value.api, SAVED, "found-1");
  assert.match(notice.bar.value!.text, /已更新“星河科技 · 数据分析师”/u);
  assert.ok(notice.bar.value!.undo);
  const both = await Promise.all([notice.takeBack(), notice.takeBack()]);
  assert.deepEqual([both, value.calls], [["undone", "undone"], ["undo u1 found-1"]]);
  assert.deepEqual([notice.bar.value!.text, notice.bar.value!.undo, notice.bar.value!.stays], ["已撤销", undefined, undefined]);
  assert.equal(await notice.takeBack(), "gone");
});

test("what was changed meanwhile is said, with the way to the application", async () => {
  const notice = useNoticeUndo();
  const value = api(() => ({ status: "changed", applicationId: "a1", parts: ["interview", "note"] }));
  notice.offer(value.api, SAVED, "found-1");
  assert.equal(await notice.takeBack(), "changed");
  assert.deepEqual(notice.bar.value, {
    text: "没有撤销：保存之后面试安排、笔记又改过了。请到「投递与面试」里自己改。", stays: true, next: "a1",
  });
  notice.offer(api(() => ({ status: "changed", applicationId: "a1", parts: ["deleted"] })).api, SAVED);
  await notice.takeBack();
  assert.equal(notice.bar.value!.next, undefined, "nothing to open");
});

/** What the bar says after an undo with this outcome. */
async function said(result: NoticeUndoResult, links: Links = {}, interviews: object[] = [], meanwhile = (): void => undefined) {
  const notice = useNoticeUndo();
  notice.offer(api(() => result, links, interviews).api, SAVED);
  meanwhile();
  await notice.takeBack();
  return notice.bar.value!;
}

test("the system calendar is only mentioned when it no longer fits the interview", async () => {
  assert.match((await said(undone({ removed: ["i1"] }), { now: ["i1"], since: ["i1"] })).text, /日历里可能还留着/u);
  const old = await said(undone({ restored: ["i1"] }), { before: ["i1"], now: ["i1"], since: ["i1"] });
  assert.match(old.text, /^已撤销。日历里可能还是撤销前的时间/u);
  assert.deepEqual([old.next, old.stays], ["a1", true]);
  // Nobody told the calendar of the new time: it shows the one that is right again.
  assert.equal((await said(undone({ restored: ["i1"] }), { before: ["i1"], now: ["i1"] })).text, "已撤销");
  // The event was taken out after the interview was called off.
  assert.match((await said(undone({ restored: ["i1"], revived: ["i1"] }), { before: ["i1"] })).text, /请打开这条投递重新加入日历/u);
});

test("a calendar file is mentioned when it was handed out, or said to be dealt with, since the save", async () => {
  const stored = new Map<string, string>();
  (globalThis as any).localStorage = { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => { stored.set(key, value); } };
  const at = (days: number) => ({ id: "i1", status: "scheduled", durationMinutes: 45, locationOrLink: null,
    scheduledAt: new Date(Date.now() + days * 86_400_000).toISOString() });
  const [was, moved] = [at(3), at(5)];
  calendarFile.rememberCalendarFile(was);
  assert.equal((await said(undone({ restored: ["i1"] }), {}, [was])).text, "已撤销", "the file has the time that is right again");
  assert.match((await said(undone({ restored: ["i1"] }), {}, [was], () => calendarFile.rememberCalendarFile(moved))).text, /撤销前的时间/u);
  calendarFile.rememberCalendarFile(was);
  assert.match((await said(undone({ restored: ["i1"] }), {}, [was], () => calendarFile.forgetCalendarFile("i1"))).text, /撤销前的时间/u);
  calendarFile.rememberCalendarFile(was);
  assert.match((await said(undone({ restored: ["i1"], revived: ["i1"] }), {}, [was], () => calendarFile.forgetCalendarFile("i1"))).text, /已经从日历里删掉/u);
  calendarFile.rememberCalendarFile(moved);
  assert.match((await said(undone({ removed: ["i1"] }))).text, /还留着刚才那场面试/u);
  assert.equal(calendarFile.hasCalendarFile("i1"), false);
  setLocale("en-US");
  try { assert.match((await said(undone({ removed: ["i1"] }), { now: ["i1"] })).text, /^Undone\. Your calendar/u); }
  finally { setLocale("zh-CN"); delete (globalThis as any).localStorage; }
});

test("a bar that is closed, or whose time is up, while the undo runs still tells how it ended", async () => {
  const notice = useNoticeUndo();
  let answer!: (result: NoticeUndoResult) => void;
  notice.offer(api(() => new Promise<NoticeUndoResult>((resolve) => { answer = resolve; })).api, SAVED);
  const undoing = notice.takeBack();
  await new Promise((resolve) => setTimeout(resolve, 0));
  notice.dismiss();
  answer({ status: "changed", applicationId: "a1", parts: ["interview"] });
  assert.equal(await undoing, "changed");
  assert.match(notice.bar.value!.text, /没有撤销：保存之后面试安排又改过了/u);
  notice.dismiss();
  assert.equal(notice.bar.value, undefined);
  assert.equal(await notice.takeBack(), "gone", "nothing of it is kept");
});

test("a notice that is saved while another is taken back keeps its own 撤销", async () => {
  const notice = useNoticeUndo();
  let answer!: (result: NoticeUndoResult) => void;
  notice.offer(api(() => new Promise<NoticeUndoResult>((resolve) => { answer = resolve; })).api, SAVED);
  const undoing = notice.takeBack();
  await new Promise((resolve) => setTimeout(resolve, 0));
  notice.offer(api(() => undone()).api, { ...SAVED, companyName: "北斗数据", undoId: "u2" });
  answer(undone());
  await undoing;
  assert.match(notice.bar.value!.text, /北斗数据/u);
  assert.ok(notice.bar.value!.undo);
});

test("an undo that failed can be tried again, and a save with nothing to take back offers none", async () => {
  const notice = useNoticeUndo();
  let fail = true;
  notice.offer(api(() => fail ? new Error("disk full") : undone()).api, SAVED);
  assert.equal(await notice.takeBack(), "failed");
  assert.ok(notice.error.value && notice.bar.value!.undo);
  fail = false;
  assert.equal(await notice.takeBack(), "undone");
  assert.equal(notice.error.value, undefined);
  const { undoId: _left, ...nothing } = SAVED;
  notice.offer(api(() => undone()).api, nothing);
  assert.equal(notice.bar.value, undefined);
});
