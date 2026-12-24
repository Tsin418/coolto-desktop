import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessStateRepository, MemoryAgentHarnessStatePersistence } from "../src/agent-task/agent-harness-state-repository.js";
import { refusedAnswerWords } from "../src/agent-task/answer-vault-rules.js";
import { AnswerVaultStore } from "../src/agent-task/answer-vault-store.js";
import { answerInput, listAnswers, saveAnswer } from "../src/desktop/main/answers/answers-ipc.js";

const create = () => new AnswerVaultStore("owner-1",
  new AgentHarnessStateRepository("owner-1", new MemoryAgentHarnessStatePersistence()));
const day = (value: string) => new Date(`2026-12-${value}T00:00:00.000Z`);
const hello = { category: "self_introduction" as const, question: "请做一个自我介绍", answer: "我是一名后端工程师。" };

test("an answer written on the page is listed at once and can be changed and deleted", async () => {
  const store = create();
  const saved = await saveAnswer(store, hello, day("01"));
  assert.deepEqual(await listAnswers(store), [{ id: saved.id, ...hello, updatedAt: "2026-12-01T00:00:00.000Z" }]);

  const changed = await saveAnswer(store, {
    ...hello, id: saved.id, updatedAt: saved.updatedAt, question: "自我介绍", category: "other", answer: "新的", siteScope: ["Jobs.Example.com"],
  }, day("02"));
  assert.deepEqual(await listAnswers(store), [changed]);
  assert.deepEqual([changed.id, changed.question, changed.category, changed.siteScope],
    [saved.id, "自我介绍", "other", ["jobs.example.com"]]);

  await store.remove(saved.id);
  assert.deepEqual(await listAnswers(store), []);
});

test("writing a new answer never replaces the one to the same question", async () => {
  const store = create();
  const first = await saveAnswer(store, hello);
  await assert.rejects(saveAnswer(store, { ...hello, question: "请做一个自我介绍：", answer: "另一段" }), /直接修改那一条/u);
  const forSite = await saveAnswer(store, { ...hello, answer: "给这家公司的", siteScope: ["careers.example.com"] });
  await assert.rejects(saveAnswer(store, { ...hello, id: forSite.id, answer: "x" }), /直接修改那一条/u);
  assert.deepEqual((await listAnswers(store)).map(({ answer }) => answer).sort(), [first.answer, "给这家公司的"].sort());
});

test("a change made from an old view of the answer is refused instead of overwriting", async () => {
  const store = create();
  const saved = await saveAnswer(store, hello, day("01"));
  await saveAnswer(store, { ...hello, id: saved.id, answer: "二" }, day("02"));
  await assert.rejects(saveAnswer(store, { ...hello, id: saved.id, updatedAt: saved.updatedAt, answer: "三" }), /别处改过/u);
  await store.remove(saved.id);
  await assert.rejects(saveAnswer(store, { ...hello, id: saved.id, answer: "三" }), /已经被删除/u);
});

test("answers saved before this page are listed, and saving one that ran out makes it usable again", async () => {
  const store = create();
  await store.upsert({
    category: "salary_range", questionKey: "期望薪资", value: "40K", scopeDomains: [],
    confirmedAt: "2026-01-01T00:00:00.000Z", expiresAt: "2026-02-01T00:00:00.000Z",
  });
  const [old] = await listAnswers(store, day("01").getTime());
  assert.equal(old?.expired, true);
  await saveAnswer(store, { ...old!, answer: "45K" }, day("01"));
  const [now] = await listAnswers(store, day("02").getTime());
  assert.deepEqual([now?.answer, now?.expired], ["45K", undefined]);
  assert.equal((await store.list()).length, 1, "forms can use it again");
});

test("long answers fit, and what only the user may fill in is refused in every category", async () => {
  const store = create();
  assert.equal((await saveAnswer(store, { ...hello, answer: "字".repeat(4_000) })).answer.length, 4_000);
  await assert.rejects(saveAnswer(store, { ...hello, question: "长", answer: "字".repeat(4_001) }), /最多 4000 字/u);
  for (const [question, answer] of [
    ["身份证号", "x"], ["性别", "男"], ["出生日期", "x"], ["婚姻状况", "x"], ["目前薪资", "20K"], ["是否残障", "否"], ["登录密码", "x"],
    ["补充说明", "身份证号：110101199001011234"], ["介绍一下自己", "我是男生，已婚"], ["其他", "目前月薪 20K"],
  ] as const) {
    await assert.rejects(saveAnswer(store, { category: "other", question, answer }), /不会保存/u, `${question} ${answer}`);
  }
});

test("ordinary sentences about work are not taken for sensitive ones", () => {
  for (const answer of [
    "在大学组织残疾人志愿服务，带领 20 人的团队。", "I embrace change and disabled a slow feature flag.",
    "负责密码学课程的助教工作", "在中央民族大学读书时做过学生会工作", "希望三年内成为技术负责人",
  ]) assert.equal(refusedAnswerWords({ category: "self_introduction", question: "请做一个自我介绍", answer }), undefined, answer);
  const pay = (answer: string) => refusedAnswerWords({ category: "salary_range", question: "期望薪资是多少？", answer });
  for (const answer of ["25-30K，14 薪", "目前期望 30K", "现居上海，30K"]) assert.equal(pay(answer), undefined, answer);
  for (const answer of ["目前 20K，期望 30K", "上一份 18K", "currently 20k"]) assert.ok(pay(answer), answer);
});

test("the host checks what the page sends", () => {
  assert.throws(() => answerInput(null), /请填写/u);
  assert.throws(() => answerInput({ ...hello, category: "password" }), /类别/u);
  assert.throws(() => answerInput({ ...hello, answer: 5 }), /请填写/u);
  assert.throws(() => answerInput({ ...hello, siteScope: "example.com" }), /网站地址无效/u);
  assert.throws(() => answerInput({ ...hello, id: "" }), /没有找到/u);
  assert.deepEqual(answerInput({ ...hello, ownerId: "someone-else" }), { ...hello, siteScope: [] });
});

test("an answer taken back after a delete keeps its last day and stays expired", async () => {
  const gone = {
    version: 1 as const, id: "gone-1", ownerId: "owner-1", category: "salary_range" as const, questionKey: "期望薪资",
    value: "30k", scopeDomains: ["localhost"], source: "user_confirmed" as const,
    confirmedAt: "2026-01-01T00:00:00.000Z", expiresAt: "2026-02-01T00:00:00.000Z", contentHash: "",
  };
  const store = create();
  const back = await saveAnswer(store, {
    category: "salary_range", question: "期望薪资", answer: "30k", restore: "gone-1",
  }, new Date("2026-12-01T00:00:00.000Z"), new Map([["gone-1", gone]]));
  assert.equal(back.expired, true);
  assert.equal(back.updatedAt, gone.confirmedAt);
  assert.deepEqual(back.siteScope, ["localhost"]);
});
