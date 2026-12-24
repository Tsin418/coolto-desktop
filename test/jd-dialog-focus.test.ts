import assert from "node:assert/strict";
import test from "node:test";

import { fakePage, type FakeNode, loadComponent, mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

// While a job was being saved the pressed button was disabled, so the focus fell on the page and
// a keyboard user had to start again behind the dialog.
registerSfc(["JobRepositoryJdDialog", "JdPicture"]);

const duplicate = { jdId: "a", title: "后端开发工程师", company: "星河科技", reason: "same_title_company" };

test("the job dialog keeps the focus when saving is refused or asks about a duplicate", async (t) => {
  let root!: FakeNode;
  (globalThis as any).window = fakePage(() => root).window;
  const { defineComponent, h, reactive } = await import("vue");
  const Dialog = await loadComponent("JobRepositoryJdDialog");
  const state = reactive<Record<string, unknown>>({ busy: false, error: undefined, proposal: undefined });
  const view = mountSfc(defineComponent({ setup: () => () => h(Dialog, { ...state }) }));
  root = view.root;
  t.after(() => view.unmount());
  const link = () => root.byTag("input").at(-1)!;
  const save = () => root.byClass("primary-button")[0]!;
  const answer = async (change: Record<string, unknown>) => {
    state.busy = true;
    await settle();
    Object.assign(state, { busy: false, ...change });
    await settle();
  };

  await answer({ error: "岗位链接只能以 http:// 或 https:// 开头" });
  assert.equal(link().focused, 1, "the field to correct");

  await answer({ error: "保存失败，请重试" });
  assert.equal(save().focused, 1, "nothing to correct: try again");

  await answer({ error: undefined, proposal: { id: "p", duplicate } });
  assert.match(root.text, /已经保存过/u);
  assert.equal(root.byClass("secondary-button")[1]!.focused, 1, "a second Enter must not save it twice");
  const before = save().focused;
  state.proposal = undefined;
  await settle();
  assert.equal(save().focused, before + 1, "back in the form");
});

// Copied pages often name no company: nobody noticed the empty field behind the long text.
test("after a posting is pasted the cursor waits in the first field it left empty", async (t) => {
  let root!: FakeNode;
  (globalThis as any).window = fakePage(() => root).window;
  const Dialog = await loadComponent("JobRepositoryJdDialog");
  for (const [text, field] of [["帮我看看这个", 0], ["数据分析师 25-40K\n深圳 3-5年", 1],
    ["公司：青橙数科\n岗位：数据分析师", undefined]] as const) {
    const view = mountSfc(Dialog);
    root = view.root;
    t.after(() => view.unmount());
    const area = root.byTag("textarea")[0]! as FakeNode & Record<string, unknown>;
    Object.assign(area, { selectionStart: 0, selectionEnd: 0 });
    area.props.onPaste({ target: area });
    area.type(text);
    await new Promise((resolve) => { setTimeout(resolve, 5); });
    await settle();
    assert.deepEqual(root.byTag("input").filter(({ props }) => props.type !== "file").map(({ focused }) => focused), [0, 1, 2, 3].map((index) => index === field ? 1 : 0), text);
  }
});

// The question about a duplicate has no fields, which looked like changed input: Escape did nothing.
test("Escape answers the question about a duplicate with the form, and keeps the pasted text", async (t) => {
  let root!: FakeNode;
  const page = fakePage(() => root);
  (globalThis as any).window = page.window;
  const { defineComponent, h, reactive } = await import("vue");
  const Dialog = await loadComponent("JobRepositoryJdDialog");
  const state = reactive<Record<string, unknown>>({ proposal: undefined });
  const asked: string[] = [];
  const view = mountSfc(defineComponent({ setup: () => () => h(Dialog, {
    ...state, onBack: () => { asked.push("back"); state.proposal = undefined; }, onClose: () => { asked.push("close"); },
  }) }));
  root = view.root;
  t.after(() => view.unmount());
  await settle();
  page.touch();
  root.byTag("textarea")[0]!.type("公司：青橙数科\n岗位：数据分析师");
  state.proposal = { id: "p", duplicate };
  await settle();
  assert.equal(await page.escape(), true);
  assert.deepEqual(asked, ["back"]);
  await page.escape();
  assert.deepEqual(asked, ["back"], "typed text is not thrown away");
});
