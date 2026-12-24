import assert from "node:assert/strict";
import test from "node:test";

import {
  parseMailScheduleLoopInput, parseResumeJobLoopInput, parseTaskId,
} from "../src/desktop/main/agent-task/agent-task-loop-input.js";

const search = {
  goal: " 找后端岗位 ", resumeId: "resume-1",
  sources: [{ provider: "lever", sourceKey: "acme", company: "Acme" }],
  applicationDomains: ["careers.acme.example", " "], validDays: 7,
};
const inbox = {
  goal: "看求职邮件", directions: ["received", "sent"], browserWebmail: true,
  mailConnectionIds: [], allowedDomains: ["mail.example"], pollIntervalMinutes: 15, validDays: 30,
};

test("the two task dialogs are read field by field", () => {
  assert.deepEqual(parseResumeJobLoopInput(search), {
    ...search, goal: "找后端岗位", applicationDomains: ["careers.acme.example"],
  });
  assert.deepEqual(parseMailScheduleLoopInput(inbox), inbox);
  assert.equal(parseTaskId(" task-1 "), "task-1");
});

test("a window cannot choose the chat, the end or the permissions of a task", () => {
  for (const extra of [
    { conversationId: "someone-elses-chat" }, { expiresAt: "2099-01-01T00:00:00.000Z" },
    { allowedActions: ["browser.submit"] }, { unattended: true },
  ]) {
    assert.throws(() => parseResumeJobLoopInput({ ...search, ...extra }), /任务设置不完整/u);
    assert.throws(() => parseMailScheduleLoopInput({ ...inbox, ...extra }), /任务设置不完整/u);
  }
});

test("a wrong value is refused in words the user can act on", () => {
  const refused: Array<[() => unknown, RegExp]> = [
    [() => parseResumeJobLoopInput({ ...search, goal: " " }), /请写下这个任务要做什么/u],
    [() => parseResumeJobLoopInput({ ...search, goal: "长".repeat(4001) }), /4000 个字/u],
    [() => parseResumeJobLoopInput({ ...search, sources: [] }), /1 到 20 家公司/u],
    [() => parseResumeJobLoopInput({ ...search, sources: Array(21).fill(search.sources[0]) }), /1 到 20 家公司/u],
    [() => parseResumeJobLoopInput({ ...search, sources: [{ ...search.sources[0], provider: "boss" }] }), /Greenhouse 和 Lever/u],
    [() => parseResumeJobLoopInput({ ...search, validDays: 0 }), /1 到 90 天/u],
    [() => parseResumeJobLoopInput({ ...search, validDays: 1.5 }), /1 到 90 天/u],
    [() => parseResumeJobLoopInput({ ...search, applicationDomains: "jobs.example" }), /任务设置不完整/u],
    [() => parseMailScheduleLoopInput({ ...inbox, directions: ["deleted"] }), /收件或发件/u],
    [() => parseMailScheduleLoopInput({ ...inbox, pollIntervalMinutes: 1 }), /5 分钟到 24 小时/u],
    [() => parseMailScheduleLoopInput({ ...inbox, browserWebmail: "yes" }), /任务设置不完整/u],
    [() => parseMailScheduleLoopInput(null), /任务设置不完整/u],
    [() => parseTaskId(""), /ID 无效/u], [() => parseTaskId({}), /ID 无效/u],
    [() => parseTaskId("x".repeat(201)), /ID 无效/u],
  ];
  for (const [parse, message] of refused) {
    assert.throws(parse, (error: Error) => {
      assert.match(error.message, message);
      assert.doesNotMatch(error.message, /[a-z]+[A-Z]|provider|boolean|array/u, "no field names or types");
      return true;
    });
  }
});
