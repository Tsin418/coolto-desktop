import assert from "node:assert/strict";
import test from "node:test";

import { jdSaveCard } from "../src/jd/approval-draft.js";
import { JdProposalStore } from "../src/jd/proposal-store.js";
import { loadComponent, mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

registerSfc(["ApprovalCard", "ApprovalItems"]);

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
