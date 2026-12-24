import assert from "node:assert/strict";
import test from "node:test";

import { neededToolGroups, type TurnSignals } from "../src/agent/tool-group-intent.js";

const POSTING = "产品经理\n岗位职责：\n1. 负责产品规划\n任职要求：\n1. 三年以上产品经验，有面试官经验优先";

function wants(text: string, groups: string[], signals?: TurnSignals): void {
  assert.deepEqual([...neededToolGroups(text, signals)].sort(), [...groups].sort(), text);
}

test("small talk needs no group", () => {
  for (const text of ["你好", "谢谢", "好的，继续", "hello", "你是谁", ""]) wants(text, []);
});

test("jobs: a link, a posting, a match", () => {
  wants("https://jobs.example/1", ["jobs"]);
  wants(POSTING, ["jobs"]);
  wants("这个岗位适合我吗", ["jobs"]);
  wants("我存了哪些岗位", ["jobs"]);
  wants("這個職位適合我嗎", ["jobs"]);
  wants("Is this job a good fit for me?", ["jobs"]);
  wants("继续", ["jobs"], { jobAction: "match" });
});

test("resume: asked for, picked, or in progress", () => {
  wants("帮我写一份简历", ["resume"]);
  wants("把第二段缩短一点", ["resume"], { workspace: true });
  wants("把第二段缩短一点", ["resume"], { editableResume: true });
  wants("請幫我優化簡歷", ["resume"]);
  wants("Tailor my resume", ["resume"]);
  wants("继续", ["resume"], { jobAction: "generate" });
});

test("materials: files, experiences, personal details, habits", () => {
  wants("整理一下", ["materials"], { attachments: true });
  wants("在实习经历里加上一条", ["materials"]);
  wants("我的电话换成 138", ["materials"]);
  wants("以后都不要用感叹号", ["materials"]);
});

test("browser: only with a page open", () => {
  wants("帮我填这个表单", []);
  wants("帮我填这个表单", ["browser"], { pageOpen: true });
  wants("你好", [], { pageOpen: true });
});

test("tracker: sent applications, interviews, replies", () => {
  wants("我投了字节跳动", ["tracker"]);
  wants("明天有个面试", ["tracker"]);
  wants("收到 offer 了", ["tracker"]);
  wants("他们一直没回复", ["tracker"]);
  wants("I applied yesterday", ["tracker"]);
  wants("这周有什么安排", ["tracker"]);
  wants("字节约我周四下午三点一面", ["tracker"]);
  wants("星河那边没下文了", ["tracker"]);
});

test("tasks: only for work that goes on without the user", () => {
  wants("每天自动帮我找几个", ["tasks"]);
  wants("定时检查邮箱", ["materials", "tasks"]);
});

test("a long text about nothing else is what the user did somewhere", () => {
  wants("我在一家公司做了很多事情。".repeat(50), ["materials"]);
});
