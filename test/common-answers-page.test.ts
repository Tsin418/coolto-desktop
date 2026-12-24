import assert from "node:assert/strict";
import test from "node:test";
import { nextTick } from "vue";

import type { CommonAnswer } from "../src/desktop/shared/types/answers.js";
import { loadComponent, mountSfc, registerSfc, type FakeNode } from "./support/tracker-sfc.js";

registerSfc(["CommonAnswersPane", "CommonAnswerCard", "CommonAnswerEditor", "IconButton", "WritingError", "ModelErrorActions"]);
const window = ((globalThis as any).window ??= {});
let items: CommonAnswer[] = [];
const calls: string[] = [];
let provider = { baseUrl: "https://api.example.com", modelId: "m", hasApiKey: false };
window.coolto = {
  answers: {
    list: async () => structuredClone(items),
    save: async (input: any) => {
      calls.push(`save ${input.id ?? "new"} ${input.answer} [${input.siteScope}]`);
      const saved = { ...input, id: input.id ?? `a${items.length + 1}`, updatedAt: "2026-12-24T00:00:00.000Z" };
      items = [...items.filter(({ id }) => id !== saved.id), saved];
      return saved;
    },
    remove: async (id: string) => { calls.push(`remove ${id}`); items = items.filter((item) => item.id !== id); },
    draft: async ({ question }: any) => { calls.push(`draft ${question}`); return { text: "模型写的初稿" }; },
  },
  aiProvider: { get: async () => provider },
  profile: { get: async () => ({ expectedSalary: "25-30K" }) },
};
const pane = await loadComponent("CommonAnswersPane", "answers");
const settle = async () => { for (let turn = 0; turn < 8; turn += 1) await nextTick(); };
const button = (root: FakeNode, label: string) => root.byTag("button")
  .find((node) => node.text.trim() === label || node.props["aria-label"] === label)!;
const field = (root: FakeNode, name: string) => root.find((node) => node.props.name === name)[0]!;
async function press(root: FakeNode, label: string): Promise<void> {
  const found = button(root, label);
  assert.ok(found, `no button "${label}" in: ${root.text}`);
  found.props.onClick({});
  await settle();
}
async function submit(root: FakeNode): Promise<void> {
  root.byTag("form")[0]!.props.onSubmit({ preventDefault() {} });
  await settle();
}
async function open(start: CommonAnswer[] = []) {
  items = start; calls.length = 0;
  const mounted = mountSfc(pane);
  await settle();
  return mounted;
}
const saved: CommonAnswer = {
  id: "a1", category: "salary_range", question: "期望薪资", answer: "40K", siteScope: ["jobs.example.com"], updatedAt: "2026-12-01T00:00:00.000Z",
};

test("an empty page offers the usual questions, and one click starts an answer that is saved at once", async () => {
  const { root, unmount } = await open();
  await press(root, "请做一个自我介绍");
  assert.equal(field(root, "question").value, "请做一个自我介绍");
  assert.equal(button(root, "请做一个自我介绍"), undefined, "the question being answered is not offered again");
  field(root, "answer").type("我是一名产品经理。");
  await submit(root);
  assert.deepEqual(calls, ["save new 我是一名产品经理。 []"]);
  assert.equal(root.byTag("form").length, 0);
  assert.match(root.byClass("answer-card")[0]!.text, /我是一名产品经理/u);
  assert.equal(button(root, "请做一个自我介绍"), undefined, "an answered question is no longer offered");
  unmount();
});

test("the salary already in the profile is the start of that answer", async () => {
  const { root, unmount } = await open();
  await press(root, "期望薪资是多少？");
  assert.equal(field(root, "answer").value, "25-30K");
  await press(root, "取消");
  unmount();
});

test("a card is changed in place, keeps its sites and is deleted with a way back", async () => {
  const { root, unmount } = await open([saved]);
  await press(root, "修改「期望薪资」");
  assert.equal(field(root, "sites").value, "jobs.example.com");
  field(root, "answer").type("45K");
  field(root, "sites").type("https://jobs.example.com/apply?id=1，careers.other.com");
  await submit(root);
  await press(root, "删除「期望薪资」");
  assert.equal(root.byClass("answer-card").length, 0);
  await press(root, "撤销");
  assert.deepEqual(calls, ["save a1 45K [jobs.example.com,careers.other.com]", "remove a1", "save new 45K [jobs.example.com,careers.other.com]"]);
  assert.match(root.byClass("answer-card")[0]!.text, /45K/u);
  unmount();
});

test("a sensitive answer is refused on the page, with the word that is in the way", async () => {
  const { root, unmount } = await open();
  await press(root, "新增回答");
  field(root, "question").type("您的身份证号");
  field(root, "answer").type("x");
  await submit(root);
  assert.deepEqual(calls, []);
  assert.match(root.byClass("form-error")[0]!.text, /「身份证」不能保存/u);
  field(root, "question").type("英语水平");
  await nextTick();
  assert.equal(root.byClass("form-error").length, 0);
  await press(root, "取消");
  unmount();
});

test("text written so far is still there after another page was looked at", async () => {
  const first = await open();
  await press(first.root, "新增回答");
  field(first.root, "question").type("你的爱好");
  first.unmount();
  const second = await open();
  assert.equal(field(second.root, "question").value, "你的爱好");
  await press(second.root, "取消");
  second.unmount();
});

test("the model is only offered when there is one, for questions it can help with, and its draft is not saved", async () => {
  const without = await open();
  await press(without.root, "为什么想加入我们公司？");
  assert.equal(button(without.root, "根据我的经历起草"), undefined);
  await press(without.root, "取消");
  without.unmount();

  provider = { ...provider, hasApiKey: true };
  const { root, unmount } = await open();
  await press(root, "期望薪资是多少？");
  assert.equal(button(root, "根据我的经历起草"), undefined);
  await press(root, "取消");
  await press(root, "为什么想加入我们公司？");
  field(root, "answer").type("我自己的开头");
  await nextTick();
  await press(root, "根据我的经历起草");
  assert.equal(field(root, "answer").value, "模型写的初稿");
  assert.deepEqual(calls, ["draft 为什么想加入我们公司？"]);
  await press(root, "换回我写的");
  assert.equal(field(root, "answer").value, "我自己的开头");
  await press(root, "取消");
  unmount();
});

test("when drafting failed and the question is emptied, no retry is left over", async () => {
  provider = { ...provider, hasApiKey: true };
  const draft = window.coolto.answers.draft;
  window.coolto.answers.draft = async () => { throw new Error("还没有经历可以参考，请先上传简历或添加经历"); };
  const { root, unmount } = await open();
  await press(root, "为什么想加入我们公司？");
  await press(root, "根据我的经历起草");
  assert.match(root.text, /还没有经历可以参考/u);
  field(root, "question").type("");
  await settle();
  assert.doesNotMatch(root.text, /还没有经历可以参考/u);
  window.coolto.answers.draft = draft;
  await press(root, "取消");
  unmount();
});

test("search looks at questions, answers and sites, and a copied answer is the whole text", async () => {
  const copied: string[] = [];
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { clipboard: { writeText: async (text: string) => { copied.push(text); } } } });
  const long = { id: "a2", category: "motivation" as const, question: "为什么加入", answer: "很长的回答".repeat(80), updatedAt: saved.updatedAt };
  const { root, unmount } = await open([saved, long]);
  const search = root.byTag("input")[0]!;
  search.type("jobs.example");
  await nextTick();
  assert.deepEqual(root.byClass("answer-card").map((card) => card.props["data-answer-id"]), ["a1"]);
  search.type("没有这个");
  await nextTick();
  assert.match(root.text, /没有找到相关回答/u);
  search.type("");
  await nextTick();
  await press(root, "复制「为什么加入」的回答");
  assert.deepEqual(copied, [long.answer]);
  unmount();
});
