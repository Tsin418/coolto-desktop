import assert from "node:assert/strict";
import test from "node:test";
import { defineComponent, h, shallowRef } from "vue";

import { jdSaveCard } from "../src/jd/approval-draft.js";
import { JdProposalStore } from "../src/jd/proposal-store.js";
import { loadComponent, mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

registerSfc(["ApprovalCard", "ApprovalItems", "JdDetailPanel", "ComposerReferenceMenu"]);

type Root = ReturnType<typeof mountSfc>["root"];
const accept = (root: Root) => root.byTag("button").find((node) => node.props["data-testid"] === "approval-accept")!;
const requirement = (text: string) => ({ clientId: "req-1", text, category: "technology", importance: "high" as const,
  keywords: [], v2Importance: "must_have" as const, v2Category: "technology" as const });

function request() {
  const store = new JdProposalStore();
  store.create("星河科技 招前端，会 React", "前端工程师", "星河科技", null, [requirement("会 React")]);
  store.wait(["招后端，会 Go", "后端工程师", "蓝鲸软件", null, [requirement("会 Go")]]);
  store.wait(["招测试", "测试工程师", null, null, [], {},
    { duplicate: { jdId: "jd-1", title: "测试工程师", company: null, reason: "same_text" } }]);
  const [draft, payload] = jdSaveCard(store.undecided());
  return { payload, view: { ...draft, id: "a-1", createdAt: "2026-12-24T00:00:00.000Z" } };
}

test("several jobs on one card start ticked, except one that is saved already", async () => {
  const { payload, view } = request();
  const decisions: any[] = [];
  const { root } = mountSfc(await loadComponent("ApprovalCard"), { request: view, onDecide: (value: unknown) => decisions.push(value) });
  assert.match(root.text, /保存 2 个岗位/u);
  assert.match(root.text, /已选 2 \/ 3/u);
  assert.match(root.text, /原文没有写这个公司名，请核对/u, "the second posting does not name its company");
  assert.match(root.text, /已有正文相同的岗位/u);
  accept(root).props.onClick();
  const ids = (payload as { jobs: Array<{ proposalId: string }> }).jobs.map(({ proposalId }) => proposalId);
  assert.deepEqual(decisions, [{ type: "accept", selection: { profileFields: [], candidateIds: ids.slice(0, 2) } }]);
});

test("select all ticks everything and then nothing, and nothing cannot be saved", async () => {
  const { root } = mountSfc(await loadComponent("ApprovalCard"), { request: request().view });
  const all = () => root.byTag("input").find((node) => node.props["data-testid"] === "approval-select-all")!;
  all().props.onChange();
  await settle();
  assert.match(root.text, /保存 3 个岗位/u);
  all().props.onChange();
  await settle();
  assert.match(root.text, /已选 0 \/ 3/u);
  assert.equal(accept(root).props.disabled, true);
});

test("a card that may still grow cannot be accepted yet", async () => {
  const { root } = mountSfc(await loadComponent("ApprovalCard"), { request: request().view, growing: true });
  assert.equal(accept(root).props.disabled, true);
  assert.match(root.text, /还在整理/u);
});

test("one job keeps its own card with the list of what it asks for", () => {
  const store = new JdProposalStore();
  store.create("招前端，会 React", "前端工程师", null, null, [requirement("会 React")]);
  const [draft] = jdSaveCard(store.undecided());
  assert.equal(draft.title, "保存岗位描述");
  assert.deepEqual(draft.preview.items?.map(({ id, title }) => [id, title]), [[undefined, "会 React"]]);
});

// The card is read again when the run behind it ends, and replaced when a job joins it. Both ticked
// every job again, at the very moment the button could be pressed: the user saved what they had unticked.
test("a job the user unticked stays unticked when the card is read again, grows, or is opened anew", async () => {
  const card = await loadComponent("ApprovalCard");
  const { view } = request();
  const shown = shallowRef(view);
  const grown = { ...view, id: "a-2", preview: { ...view.preview,
    items: [...view.preview.items!, { id: "job-new", title: "产品经理" }] } };
  const page = defineComponent({ setup: () => () => h(card, { request: shown.value }) });
  const { root, unmount } = mountSfc(page);
  root.byTag("input").find((node) => node.props.value === view.preview.items![0]!.id)!
    .props["onUpdate:modelValue"]([view.preview.items![1]!.id]);
  await settle();
  assert.match(root.text, /保存 1 个岗位/u);
  shown.value = structuredClone(view);
  await settle();
  assert.match(root.text, /已选 1 \/ 3/u, "read again");
  shown.value = grown;
  await settle();
  assert.match(root.text, /已选 2 \/ 4/u, "the new job is ticked, the unticked one is not");
  unmount();
  assert.match(mountSfc(card, { request: grown }).root.text, /已选 2 \/ 4/u, "after another page was open");
});

test("what was typed on a card stays when the same card is read again", async () => {
  const card = await loadComponent("ApprovalCard");
  const profile = (id: string) => ({ id, actionType: "profile.update", title: "更新个人信息", description: "", risk: "write",
    preview: { summary: [], profileFields: [{ field: "phone", label: "电话", currentValue: "", proposedValue: "138", selectedByDefault: true }] } });
  const shown = shallowRef(profile("a-1"));
  const decisions: any[] = [];
  const { root } = mountSfc(defineComponent({
    setup: () => () => h(card, { request: shown.value, onDecide: (value: unknown) => decisions.push(value) }) }));
  root.byTag("input").find((node) => node.props["aria-label"] === "电话")!.props["onUpdate:modelValue"]("139");
  shown.value = profile("a-1");
  await settle();
  accept(root).props.onClick();
  assert.deepEqual(decisions[0].selection.profileFields, [{ field: "phone", value: "139" }]);
});

test("the open job shows its kinds of requirement in words, and none where there is none", async () => {
  const kinds = ["other", "qualification", "responsibility", "domain", "technology"];
  const { root } = mountSfc(await loadComponent("JdDetailPanel"), { data: { title: "前端工程师", status: "saved", jdId: "jd-1",
    sourceKind: "pasted", sourceUrl: null, company: null, targetRole: null,
    requirements: kinds.map((category) => ({ text: "x", category, importance: "high", keywords: [] })) } });
  const list = root.byClass("jd-requirements-list")[0]!.text;
  assert.doesNotMatch(list, /[a-w]{3,}/u);
  for (const word of ["任职资格", "职责", "业务领域", "技术"]) assert.match(list, new RegExp(word, "u"));
});

test("the reference menu closes when the Tab key leaves it", async (t) => {
  const page = globalThis as any;
  const { addEventListener } = page.window;
  t.after(() => { page.window.addEventListener = addEventListener; });
  const listeners = new Map<string, (event: unknown) => void>();
  page.window.addEventListener = (type: string, listener: (event: unknown) => void) => listeners.set(type, listener);
  const { root } = mountSfc(await loadComponent("ComposerReferenceMenu"));
  const options = () => root.byClass("composer-reference-options").length;
  root.byTag("button")[0]!.props.onClick();
  await settle();
  assert.equal(options(), 1);
  listeners.get("focusin")!({ target: {} });
  await settle();
  assert.equal(options(), 0);
});
