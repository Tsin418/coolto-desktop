import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { nextTick } from "vue";

import type { CommonAnswer } from "../src/desktop/shared/types/answers.js";
import { loadComponent, mountSfc, registerSfc, type FakeNode } from "./support/tracker-sfc.js";

registerSfc(["CommonAnswersPane", "CommonAnswerCard", "CommonAnswerEditor", "IconButton"]);
const { OpenForms } = await import("../src/desktop/renderer/src/app/open-forms.js");
const window = ((globalThis as any).window ??= {});
const day = (value: number) => `2026-12-${String(value).padStart(2, "0")}T00:00:00.000Z`;
const answer = (id: string, question: string, over: Partial<CommonAnswer> = {}): CommonAnswer =>
  ({ id, category: "motivation", question, answer: `${question}的回答`, updatedAt: day(1), ...over });
let items: CommonAnswer[] = [];
let draftReply: Promise<{ text: string }>;
const saves: any[] = [];
window.coolto = {
  answers: {
    list: async () => structuredClone(items),
    save: async (input: any) => {
      saves.push(input);
      const before = items.find(({ id }) => id === input.id);
      if (input.id && !before) throw new Error("这条回答已经被删除。再保存一次，会作为新回答存下来");
      if (before && before.updatedAt !== input.updatedAt) throw new Error("这条回答刚刚在别处改过。再保存一次会换成你写的，点「取消」可以看到改过的版本");
      const saved = { ...input, id: input.id ?? `new${items.length}`, updatedAt: day(9) };
      items = [...items.filter(({ id }) => id !== saved.id), saved];
      return saved;
    },
    remove: async (id: string) => { items = items.filter((item) => item.id !== id); },
    draft: () => draftReply,
  },
  aiProvider: { get: async () => ({ baseUrl: "https://api.example.com", modelId: "m", hasApiKey: true }) },
  profile: { get: async () => ({}) },
};
const pane = await loadComponent("CommonAnswersPane", "answers");
const settle = async () => { for (let turn = 0; turn < 10; turn += 1) await nextTick(); };
const button = (root: FakeNode, label: string) => root.byTag("button")
  .find((node) => node.text.trim() === label || node.props["aria-label"] === label);
const field = (root: FakeNode, name: string) => root.find((node) => node.props.name === name)[0];
const press = async (root: FakeNode, label: string) => {
  assert.ok(button(root, label), `no button "${label}" in: ${root.text}`);
  button(root, label)!.props.onClick({}); await settle();
};
const submit = async (root: FakeNode) => { root.byTag("form")[0]!.props.onSubmit({ preventDefault() {} }); await settle(); };
const escape = async (root: FakeNode) => {
  root.byTag("form")[0]!.props.onKeydown({ key: "Escape", preventDefault() {} }); await settle();
};
const open = async () => { const mounted = mountSfc(pane); await settle(); return mounted; };
beforeEach(() => { items = [answer("a", "为什么加入"), answer("b", "为什么离职")]; saves.length = 0; });

test("starting on another answer does not throw away the one being written", async () => {
  const { root, unmount } = await open();
  await press(root, "修改「为什么加入」");
  field(root, "answer")!.type("写了很久的一段");
  await settle();
  for (const other of ["修改「为什么离职」", "新增回答", "请做一个自我介绍"]) {
    await press(root, other);
    assert.equal(field(root, "answer")!.value, "写了很久的一段", other);
    assert.match(root.text, /先保存或取消/u, "it says what to do first");
  }
  await submit(root);
  assert.equal(saves[0].answer, "写了很久的一段");
  await press(root, "修改「为什么离职」");
  assert.equal(field(root, "answer")!.value, "为什么离职的回答", "nothing is in the way any more");
  await press(root, "修改「为什么加入」");
  assert.equal(field(root, "answer")!.value, "写了很久的一段", "a form nobody typed into gives way at once");
  await press(root, "取消");
  unmount();
});

test("text kept from an earlier look is still unsaved: Escape leaves it, and quitting asks about it", async () => {
  const forms = new OpenForms();
  const first = await open();
  await press(first.root, "新增回答");
  field(first.root, "question")!.type("你的爱好");
  first.unmount();
  assert.deepEqual(forms.titles(), ["新增回答"], "also while another page is open");
  const second = await open();
  assert.equal(second.root.byTag("form")[0]!.props["data-unsaved"], true);
  await escape(second.root);
  assert.equal(field(second.root, "question")?.value, "你的爱好");
  forms.forget();
  assert.deepEqual(forms.titles(), [], "the user chose to quit without it");
  await press(second.root, "取消");
  second.unmount();
  assert.deepEqual(new OpenForms().titles(), []);
});

test("an answer changed elsewhere is shown as it is now, and can be changed again", async () => {
  const { root, unmount } = await open();
  await press(root, "修改「为什么加入」");
  field(root, "answer")!.type("我的新版本");
  items = [answer("a", "为什么加入", { answer: "助手存的版本", updatedAt: day(5) }), items[1]!];
  await submit(root);
  assert.match(root.byClass("form-error")[0]!.text, /刚刚在别处改过/u);
  assert.equal(field(root, "answer")!.value, "我的新版本", "what was typed is not lost");
  await press(root, "取消");
  assert.match(root.text, /助手存的版本/u);
  await press(root, "修改「为什么加入」");
  field(root, "answer")!.type("合并后的版本");
  await submit(root);
  assert.equal(root.byTag("form").length, 0);
  assert.match(root.text, /合并后的版本/u);
  unmount();
});

test("an answer changed while another page was open is not replaced before the user was told", async () => {
  const first = await open();
  await press(first.root, "修改「为什么加入」");
  field(first.root, "answer")!.type("我的新版本");
  first.unmount();
  items = [answer("a", "为什么加入", { answer: "助手存的版本", updatedAt: day(5) }), items[1]!];
  const second = await open();
  await submit(second.root);
  assert.match(second.root.byClass("form-error")[0]!.text, /刚刚在别处改过/u);
  assert.ok(items.some((item) => item.answer === "助手存的版本"));
  await submit(second.root);
  assert.ok(items.some((item) => item.answer === "我的新版本"), "saving once more is meant that way");
  second.unmount();
});

test("text for an answer that is gone meanwhile can still be saved, as a new one", async () => {
  const { root, unmount } = await open();
  await press(root, "修改「为什么加入」");
  field(root, "answer")!.type("不想丢的文字");
  items = [items[1]!];
  await submit(root);
  assert.equal(field(root, "answer")?.value, "不想丢的文字");
  await submit(root);
  assert.equal(root.byTag("form").length, 0);
  assert.ok(items.some((item) => item.answer === "不想丢的文字"));
  unmount();
});

test("a search never hides the answer being written or the one just saved", async () => {
  const { root, unmount } = await open();
  await press(root, "修改「为什么加入」");
  field(root, "answer")!.type("正在写");
  root.byTag("input")[0]!.type("离职");
  await settle();
  assert.equal(field(root, "answer")?.value, "正在写");
  await submit(root);
  assert.ok(root.byClass("answer-card").some((card) => /正在写/u.test(card.text)), root.text);
  unmount();
});

test("a draft that arrives after the page was left is there on return, and never replaces own words", async () => {
  for (const own of ["", "我自己的开头"]) {
    let arrive!: (reply: { text: string }) => void;
    draftReply = new Promise((resolve) => { arrive = resolve; });
    const first = await open();
    await press(first.root, "为什么应聘这个岗位？");
    if (own) field(first.root, "answer")!.type(own);
    await settle();
    await press(first.root, "根据我的经历起草");
    first.unmount();
    arrive({ text: "模型写的初稿" });
    await settle();
    const second = await open();
    assert.equal(field(second.root, "answer")!.value, own || "模型写的初稿");
    await press(second.root, "取消");
    second.unmount();
  }
});
