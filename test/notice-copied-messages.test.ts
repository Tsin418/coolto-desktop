import assert from "node:assert/strict";
import test from "node:test";

import { readNotice } from "../src/inbox-signals/notice-reading.js";
import { CORPUS } from "./support/notice-corpus.js";

/** A Thursday, 10:00 in Shanghai. */
const now = Date.parse("2026-12-24T02:00:00Z");
const read = (text: string, receivedAt?: string) => readNotice(text, { now, deviceZone: "Asia/Shanghai", receivedAt });

test("messages copied from chats, job apps, texts and mails give the time they mean, or none", () => {
  for (const [name, text, want] of CORPUS) {
    const { update, about } = read(text);
    const got = !update ? "no" : update.interview?.startsAt
      ?? (update.deadline ? `due${about.estimated ? "+est" : ""} ${update.deadline.dueAt}` : update.change);
    assert.equal(got, want, name);
  }
});

test("how long it takes and who asks are read and kept empty when not written", () => {
  const interview = (tail: string) => read(`【微光科技】邀请您12月28日14:00参加视频面试${tail}`).update!.interview!;
  assert.deepEqual([interview("，大概1小时，面试官是刘工").durationMinutes, interview("，面试官是刘工").interviewer], [60, "刘工"]);
  assert.deepEqual([interview("，约45分钟").durationMinutes, interview("").durationMinutes, interview("").interviewer],
    [45, undefined, undefined]);
  for (const tail of ["，面试官是公司的技术负责人", "，面试官是谁后续通知", "，请大约提前15分钟到"]) {
    assert.deepEqual([interview(tail).interviewer, interview(tail).durationMinutes], [undefined, undefined], tail);
  }
});

test("a span is counted from when the mail came in, else from now", () => {
  const found = read("【蓝鲸互动】请于3天内完成在线测评", "2026-12-23T01:00:00Z");
  assert.deepEqual([found.update!.deadline!.dueAt, found.about.estimated], ["2026-12-26T09:00", "received"]);
  for (const text of ["【蓝鲸互动】请在面试前24小时内确认是否参加测评", "【蓝鲸互动】请在2天内完成测评，测评链接有效期7天",
    "【蓝鲸互动】打开链接开始后2小时内完成笔试", "【蓝鲸互动】在线笔试限时2小时内完成"]) {
    assert.equal(read(text).update, null, text);
  }
});
