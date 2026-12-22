import assert from "node:assert/strict";
import test from "node:test";
import { nextTick } from "vue";

import { FakeNode, loadComponent, mountSfc, registerSfc } from "./support/tracker-sfc.js";

registerSfc(["Sidebar", "SidebarConversationSearch"]);
const asked: string[] = [];
let answer: (query: string) => Promise<Array<{ id: string; snippet?: string }>> = async () => [];
(globalThis as any).window = {
  coolto: { conversations: { search: (query: string) => { asked.push(query); return answer(query); } } },
  addEventListener: () => undefined, removeEventListener: () => undefined,
};
const Sidebar = await loadComponent("Sidebar");
const { knownTexts } = await import("../src/desktop/renderer/src/i18n/locale.js");
const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const conversations = ["简历修改", "Kafka 面试", "天气"].map((title, index) => ({
  id: `c-${index}`, title, messageCount: 1, updatedAt: "2026-01-01T00:00:00.000Z", createdAt: "",
}));
function mount(props: object = {}) {
  const selected: string[] = [];
  const view = mountSfc(Sidebar, {
    conversations, currentId: "c-0", dark: false, resumeDrafts: [], currentDraftId: undefined,
    activeView: "chat", generating: false, updateState: { status: "idle" },
    onSelect: (id: string) => selected.push(id), ...props,
  });
  const button = (label: string) => view.root.byTag("button").find((node) => node.props["aria-label"] === label)!;
  const field = () => view.root.byTag("input")[0]!;
  const rows = () => view.root.byClass("conversation-row");
  const open = async () => { button("搜索对话").props.onClick(); await nextTick(); return field(); };
  return { ...view, button, field, rows, open, selected };
}
const press = (node: FakeNode, key: string) => {
  let prevented = false;
  const event = { key, isComposing: false, keyCode: 0, target: node, currentTarget: node, preventDefault: () => { prevented = true; }, stopPropagation: () => undefined };
  for (const handler of [node.props.onKeydown].flat()) handler?.(event);
  return prevented;
};

test("the list shows what was found, with the words around it, and says when nothing was", async () => {
  const { open, root, rows, field, button, unmount } = mount();
  assert.equal(root.byTag("input").length, 0, "the field stays out of the way until it is asked for");
  await open();
  assert.equal(field().focused, 1);
  answer = async () => [{ id: "c-1" }, { id: "c-0", snippet: "…把 Kafka 补偿机制放到第一句…" }, { id: "gone" }];
  field().type("Kafka"); await wait(250);
  assert.deepEqual(asked, ["Kafka"]);
  assert.deepEqual(rows().map((row) => row.byClass("conversation-title")[0]!.text),
    ["Kafka 面试", "简历修改…把 Kafka 补偿机制放到第一句…"]);
  answer = async () => [];
  field().type("没有这个"); await wait(250);
  assert.equal(rows().length, 0);
  assert.match(root.byClass("conversation-search-empty")[0]!.text, /没有找到包含“没有这个”的对话/u);
  button("清除搜索").props.onClick(); await nextTick();
  assert.equal(rows().length, 3);
  for (const text of ["搜索对话", "搜索标题或聊天内容", "没有找到包含“{query}”的对话", "清除搜索", "搜索没有完成，请再试一次"]) {
    assert.ok(knownTexts()[text], `not translated: ${text}`);
  }
  unmount();
});

test("a slow answer to an older word never replaces the newer one", async () => {
  const { open, rows, unmount } = mount();
  const field = await open();
  let late!: (hits: Array<{ id: string }>) => void;
  answer = () => new Promise((resolve) => { late = resolve; });
  field.type("旧"); await wait(250);
  answer = async () => [{ id: "c-2" }];
  field.type("新"); await wait(250);
  late([{ id: "c-0" }]); await wait();
  assert.deepEqual(rows().map((row) => row.byClass("conversation-title")[0]!.text), ["天气"]);
  unmount();
});

test("a failed search says so instead of showing nothing", async () => {
  const { open, root, unmount } = mount();
  answer = async () => { throw new Error("disk"); };
  (await open()).type("词"); await wait(250);
  assert.match(root.byClass("conversation-search-empty")[0]!.text, /搜索没有完成/u);
  unmount();
});

test("Enter opens the first result and Escape gives the whole list back", async () => {
  const { open, rows, root, selected, button, unmount } = mount();
  answer = async () => [{ id: "c-2" }, { id: "c-1" }];
  const field = await open();
  field.type("词");
  // Before the answer is there, Enter must not open an unrelated conversation.
  press(field, "Enter");
  assert.deepEqual(selected, []);
  await wait(250);
  press(field, "Enter");
  assert.deepEqual(selected, ["c-2"]);
  assert.equal(press(field, "Escape"), true);
  await nextTick();
  assert.equal(root.byTag("input").length, 0);
  assert.equal(rows().length, 3);
  assert.equal(button("搜索对话").focused, 1);
  unmount();
});
