import assert from "node:assert/strict";
import test from "node:test";
import { pathToFileURL } from "node:url";

import type { NoticeUndoResult } from "../src/desktop/shared/types.js";

import "./support/tracker-sfc.js";

// Loaded by address: the renderer is type-checked with its own settings.
const { useNoticeUndo } = await import(pathToFileURL(`${process.cwd()}/src/desktop/renderer/src/mail/use-notice-undo.ts`).href);

const SAVED = { applicationId: "a1", companyName: "星河科技", roleName: "数据分析师", undoId: "u1" };

function api(answer: () => NoticeUndoResult | Error, linked: string[] = []) {
  const calls: string[] = [];
  return {
    calls,
    api: {
      mailConnections: { undoNotice: async (id: string) => {
        calls.push(`undo ${id}`);
        const result = answer();
        if (result instanceof Error) throw result;
        return result;
      } },
      mailboxes: { restore: async (id: string) => { calls.push(`restore ${id}`); } },
      calendar: { linkedInterviews: async () => linked },
      tracker: { detail: async () => ({ interviews: [] }) },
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
  assert.deepEqual([both, value.calls], [["undone", "undone"], ["undo u1", "restore found-1"]]);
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
  assert.deepEqual(value.calls, ["undo u1"], "the mail stays off the list");
  notice.offer(api(() => ({ status: "changed", applicationId: "a1", parts: ["deleted"] })).api, SAVED);
  await notice.takeBack();
  assert.equal(notice.bar.value!.next, undefined, "nothing to open");
});

test("an interview that stays in the system calendar is mentioned", async () => {
  const notice = useNoticeUndo();
  notice.offer(api(() => undone({ removed: ["i1"] }), ["i1"]).api, SAVED);
  await notice.takeBack();
  assert.match(notice.bar.value!.text, /日历里可能还留着/u);
  notice.offer(api(() => undone({ restored: ["i1"] }), ["i1"]).api, SAVED);
  await notice.takeBack();
  assert.match(notice.bar.value!.text, /日历里可能还是撤销前的时间/u);
  assert.equal(notice.bar.value!.next, "a1");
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
