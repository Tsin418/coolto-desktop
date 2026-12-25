import assert from "node:assert/strict";
import test from "node:test";

import type { NoticeUndoResult } from "../src/desktop/shared/types.js";
import { mail } from "./support/mail-samples.js";
import { lines, mailbox } from "./support/mailbox-fixture.js";

const INVITE = "您好，感谢您投递星河科技的后端开发工程师岗位，诚邀您参加一面。\n面试时间：2026年12月30日（周三）14:00\n面试方式：腾讯会议";
const LISTED = ["interview 星河科技 2026-12-30T06:00:00.000Z"];
const invite = (uid: number) => mail({ uid, from: "星河科技招聘 <hr@xinghe.example>", subject: "【星河科技】面试邀请", text: INVITE });
type Box = Awaited<ReturnType<typeof mailbox>>;

/** One mail in the list, of an application that is saved. */
async function withMail(work: (box: Box, id: string) => Promise<void>): Promise<void> {
  const box = await mailbox({ mails: [invite(2)] });
  try {
    await box.apply("星河科技");
    await box.connected();
    const [found] = await box.watch.found();
    await work(box, found!.id);
  } finally { await box.close(); }
}
async function save(box: Box, text: string): Promise<string> {
  const view = await box.notices.check({ text });
  assert.ok(view.recognized && view.update, JSON.stringify(view));
  return (await box.notices.save(view.update.id)).undoId!;
}
/** What is on the disk, as the next start of the app reads it. */
const onDisk = (box: Box) => (box.saved.value as { found: { id: string }[] }).found.map((item) => item.id);

test("a mail that was saved and taken back waits on the list again, also after a restart", async () => {
  await withMail(async (box, id) => {
    for (let round = 0; round < 2; round += 1) {
      const undoId = await save(box, await box.watch.text(id));
      await box.watch.dismiss(id);
      assert.deepEqual([await box.watch.found(), onDisk(box)], [[], []]);
      assert.equal((await box.watch.takeBack(id, () => box.notices.undo(undoId))).status, "undone");
      assert.deepEqual(lines(await box.watch.found()), LISTED);
      assert.deepEqual(lines(await box.open().found()), LISTED);
    }
    // The same mail does not come a second time.
    await box.watch.check();
    assert.equal((await box.watch.found()).length, 1);
  });
});

test("a mail that left the list because a pasted notice said the same comes back with the undo of that one", async () => {
  await withMail(async (box) => {
    const undoId = await save(box, "【星河科技】邀请您参加后端开发工程师岗位的面试，时间：12月30日 14:00");
    assert.deepEqual(await box.watch.found(), [], "the tracker has it");
    await box.watch.takeBack(undefined, () => box.notices.undo(undoId));
    assert.deepEqual(lines(await box.watch.found()), LISTED);
  });
});

test("the mail of an offer or a refusal comes back too, whatever the application was before", async () => {
  const letters = {
    offer: { subject: "【星河科技】录用通知", text: "您好，恭喜您通过全部面试，星河科技决定录用您为后端开发工程师。请在12月30日前回复。" },
    rejection: { subject: "【星河科技】应聘结果通知", text: "您好，感谢您应聘星河科技的后端开发工程师岗位。很遗憾，您未能通过本次面试，祝您求职顺利。" },
  };
  for (const status of ["applied", "interviewing", "offer", "no_response"] as const) for (const [kind, letter] of Object.entries(letters)) {
    if (status === "offer" && kind === "rejection") continue; // The notice dialog does not save that one.
    const box = await mailbox({ mails: [mail({ uid: 2, from: "星河科技招聘 <hr@xinghe.example>", ...letter })] });
    try {
      const { id: applicationId } = await box.apply("星河科技", "后端开发工程师", status);
      await box.connected();
      const listed = await box.watch.found();
      assert.equal(listed.length, 1, `${kind}, ${status}`);
      const undoId = await save(box, await box.watch.text(listed[0]!.id));
      await box.watch.dismiss(listed[0]!.id);
      assert.equal((await box.watch.takeBack(listed[0]!.id, () => box.notices.undo(undoId))).status, "undone");
      assert.equal((await box.applications.getApplication(applicationId)).status, status);
      assert.deepEqual(lines(await box.watch.found()), lines(listed), `${kind}, ${status}`);
      assert.deepEqual(lines(await box.watch.found()), lines(listed), `${kind}, ${status}, looked at again`);
    } finally { await box.close(); }
  }
});

test("one the user turned away stays away when something else is taken back", async () => {
  await withMail(async (box, id) => {
    await box.watch.dismiss(id);
    const undoId = await save(box, "【星河科技】邀请您参加后端开发工程师岗位的面试，时间：12月30日 14:00");
    await box.watch.takeBack(undefined, () => box.notices.undo(undoId));
    assert.deepEqual(await box.watch.found(), []);
  });
});

test("a list that is being read while the undo runs does not take the mail off again", async () => {
  await withMail(async (box, id) => {
    const undoId = await save(box, await box.watch.text(id));
    // The page reads the list as soon as the save is known.
    const reading = box.watch.found();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await box.watch.dismiss(id);
    await box.watch.takeBack(id, () => box.notices.undo(undoId));
    await reading;
    assert.deepEqual(lines(await box.watch.found()), LISTED);
  });
});

test("a quit in the middle of an undo loses no mail", async () => {
  await withMail(async (box, id) => {
    const undoId = await save(box, await box.watch.text(id));
    await box.watch.dismiss(id);
    let atUndo: string[] = [];
    await box.watch.takeBack(id, () => { atUndo = onDisk(box); return box.notices.undo(undoId); });
    assert.deepEqual(atUndo, [id], "it is on the disk before the record goes back");
  });
});

test("what was not taken back stays off the list, and a list that cannot be saved does not hinder the undo", async () => {
  await withMail(async (box, id) => {
    const undoId = await save(box, await box.watch.text(id));
    await box.watch.dismiss(id);
    const changed: NoticeUndoResult = { status: "changed", applicationId: "a", parts: ["interview"] };
    assert.deepEqual(await box.watch.takeBack(id, async () => changed), changed);
    await assert.rejects(box.watch.takeBack(id, async () => { throw new Error("disk full"); }), /disk full/u);
    assert.deepEqual([await box.watch.found(), onDisk(box)], [[], []]);
    Object.defineProperty(box.saved, "value", { get: () => undefined, set: () => { throw new Error("EBUSY"); }, configurable: true });
    assert.equal((await box.watch.takeBack(id, () => box.notices.undo(undoId))).status, "undone");
    assert.deepEqual(lines(await box.watch.found()), LISTED);
  });
});

test("nothing comes back of a mailbox that was disconnected", async () => {
  await withMail(async (box, id) => {
    const undoId = await save(box, await box.watch.text(id));
    await box.watch.dismiss(id);
    await box.watch.disconnect((await box.watch.state()).mailboxes[0]!.id);
    assert.equal((await box.watch.takeBack(id, () => box.notices.undo(undoId))).status, "undone");
    assert.deepEqual(await box.watch.found(), []);
  });
});
