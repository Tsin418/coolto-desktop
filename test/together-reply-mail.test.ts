/** An answer is being written while the mailbox holds a newer word from the same company. */
import assert from "node:assert/strict";
import test from "node:test";

import { mail } from "./support/mail-samples.js";
import { mailbox } from "./support/mailbox-fixture.js";
import { applicationRecord, interviewRecord, loadComponent, mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

registerSfc(["ReplyDialog", "ReplyUncheckedNotice"]);
const page = globalThis as any;
page.HTMLElement = class {};
page.document = { querySelectorAll: () => [], activeElement: null };
page.localStorage = { getItem: () => null, setItem: () => undefined };
const dialog = await loadComponent("ReplyDialog", "reply");

const invitation = (uid: number, day: string, subject: string, words: string) => mail({
  uid, from: "星河科技招聘 <hr@xinghe.example>", subject, text: `张同学，您好。${words}后端开发工程师岗位的面试时间：12月${day}日 14:00，线上视频。`,
});

test("before an interview is confirmed, the mail that moved it is pointed at", async () => {
  const box = await mailbox({ mails: [] });
  try {
    const saved = await box.apply("星河科技", "后端开发工程师", "interviewing");
    const round = await box.interview(saved.id, "2026-12-28T06:00:00Z");
    await box.connected();
    let changed: () => void = () => undefined;
    let checks = 0;
    const api = {
      applications: { get: async () => applicationRecord("星河科技", { id: saved.id, jdId: null, roleName: "后端开发工程师" }), list: async () => ({ items: [] }) },
      tracker: { overview: async () => ({ interviews: [interviewRecord(round.id, { applicationId: saved.id, scheduledAt: "2099-12-28T06:00:00Z" })], notes: [], reminders: [], statusEvents: [] }) },
      profile: { get: async () => ({ fullName: "李敏" }) }, apply: {}, notes: {}, replySources: { get: async () => undefined }, data: { onChanged: () => () => undefined },
      mailboxes: {
        state: () => box.watch.state(), found: () => box.watch.found(),
        onChanged: (listener: () => void) => { changed = listener; return () => undefined; },
      },
    };
    const { root, unmount } = mountSfc(dialog, { api, request: { applicationId: saved.id }, onCheck: () => { checks += 1; } });
    await settle();
    const find = (id: string) => root.find((node) => node.props["data-testid"] === id)[0];
    assert.equal(find("reply-unchecked"), undefined, "nothing of this company waits");

    // The mail comes in while the dialog is open.
    box.server.mails.push(invitation(3, "30", "【星河科技】面试时间调整", "由于面试官时间冲突，原定12月28日 14:00 的面试改期，"));
    await box.watch.check();
    changed();
    await settle(20);
    assert.match(find("reply-unchecked")?.text ?? "", /还没核对.*面试改期：星河科技/u);
    find("reply-check")!.props.onClick({});
    assert.equal(checks, 1);

    // Words changed here would be lost on the way to the mail.
    find("reply-body")!.type("我自己写的话");
    await settle();
    assert.equal(find("reply-check"), undefined);
    assert.ok(find("reply-unchecked"));
    unmount();
  } finally { await box.close(); }
});
