import assert from "node:assert/strict";
import test from "node:test";
import { nextTick } from "vue";

import type { PreferenceMutationInputV1 } from "../src/preference/types.js";
import { loadComponent, mountSfc, registerSfc, stub, stubs } from "./support/tracker-sfc.js";

// The form asked for "resume.tone" as free text, so typing 克制 was refused, and it showed a raw
// fingerprint field, scope codes and a paragraph about "Answer Vault".
registerSfc(["PreferenceDialog", "PreferenceRow", "PreferenceSuggestionCard"]);

const view = (input: object) => ({
  id: "p1", key: "resume.tone", value: "restrained", scope: { kind: "global" }, priority: 50, status: "active",
  source: "explicit_user", deletedAt: null, expiresAt: null, syncStatus: "pending", localUsage: null, ...input,
});
const suggestion = {
  id: "s1", key: "job_search.location_priority", proposedValue: ["上海"], scope: { kind: "global" },
  observationCount: 3, patternHash: "h", rationale: { code: "repeated_selection_pattern", referenceHashes: [] },
};

async function open(items: object[], suggestions: object[] = []) {
  const created: PreferenceMutationInputV1[] = [];
  const updated: Array<[string, PreferenceMutationInputV1]> = [];
  const accepted: Array<[PreferenceMutationInputV1, string]> = [];
  const proposal = (input: PreferenceMutationInputV1) => ({ id: "w1", explanation: "创建长期偏好", current: null, next: input });
  const api = { preferences: {
    list: async () => items,
    prepareCreate: async (input: PreferenceMutationInputV1) => { created.push(input); return proposal(input); },
    prepareUpdate: async (id: string, input: PreferenceMutationInputV1) => { updated.push([id, input]); return proposal(input); },
    prepareCreateFromSuggestion: async (input: PreferenceMutationInputV1, id: string) => {
      // The bridge copies what it is given and refuses a reactive value.
      accepted.push([structuredClone(input), id]);
      return proposal(input);
    },
    prepareDelete: async () => ({ ...proposal(items[0] as PreferenceMutationInputV1), action: "delete", current: items[0],
      next: { ...items[0], status: "disabled", deletedAt: "2026-12-22T00:00:00.000Z" } }),
    prepareDisable: async () => ({ ...proposal(items[0] as PreferenceMutationInputV1), action: "disable", current: items[0],
      next: { ...items[0], status: "disabled" } }),
    executeProposal: async () => undefined,
    suggestions: { list: async () => suggestions, clearSuppressed: async () => undefined },
  } };
  const { root } = mountSfc(await loadComponent("PreferenceDialog"), { api });
  const settle = async () => { for (let turn = 0; turn < 6; turn += 1) await nextTick(); };
  await settle();
  const click = async (label: RegExp) => {
    const button = root.byTag("button").find((item) => label.test(item.text) || label.test(item.props["aria-label"] ?? ""));
    assert.ok(button, `no button ${label}`);
    button.props.onClick();
    await settle();
  };
  const submit = async () => { root.byTag("form")[0]!.props.onSubmit({ preventDefault() {} }); await settle(); };
  return { root, created, updated, accepted, click, submit, settle };
}

test("saved preferences read as plain words", async () => {
  const { root } = await open([
    view({}), view({ id: "p2", key: "job_search.work_mode", value: "remote", status: "disabled" }),
    view({ id: "p3", key: "resume.avoid_terms", value: ["抓手", "赋能"], localUsage: { useCount: 2, lastUsedAt: null } }),
  ]);
  assert.match(root.text, /简历语气\s*克制/u);
  assert.match(root.text, /工作方式\s*远程/u);
  assert.match(root.text, /抓手、赋能/u);
  assert.match(root.text, /已停用/u);
  assert.doesNotMatch(root.text, /resume\.|job_search|global|restrained|Answer Vault|ANA|指纹|云/u);
});

test("a rule with fixed values is chosen from a list and saved without internal fields", async () => {
  const { root, created, click, submit, settle } = await open([]);
  await click(/新增偏好/u);
  const [rule, value] = stubs("DialogSelect");
  assert.deepEqual(value!.options.map(({ label }: { label: string }) => label), ["标准", "克制", "直接"]);
  assert.doesNotMatch(root.text, /指纹|作用域|优先级/u);
  assert.equal(rule!.options.length, 5);
  value!["onUpdate:modelValue"]("direct");
  await submit();
  assert.deepEqual(created, [{ key: "resume.tone", value: "direct", priority: 50, scope: { kind: "global" } }]);
  assert.match(root.text, /确认偏好变更/u);
  assert.match(root.text, /直接/u);
  await settle();
});

test("changing the rule never keeps a value that does not belong to it", async () => {
  const { root, click, submit, created, settle } = await open([]);
  await click(/新增偏好/u);
  stubs("DialogSelect").at(-2)!["onUpdate:modelValue"]("resume.avoid_terms");
  await settle();
  const input = root.byTag("input")[0]!;
  assert.equal(input.props.value, "");
  await submit();
  assert.equal(created.length, 0, "an empty value is not sent");
  assert.match(root.text, /请填写内容/u);
  input.props.onInput({ target: { value: "赋能，抓手" } });
  await submit();
  assert.deepEqual(created[0]!.value, ["赋能", "抓手"]);
});

test("editing keeps the rule, its scope and its priority", async () => {
  const scope = { kind: "resume", targetFingerprint: "a".repeat(64) };
  const { root, updated, click, submit } = await open([view({ scope, priority: 70 })]);
  assert.match(root.text, /只用于主要求职目标/u);
  await click(/^编辑/u);
  stub("DialogSelect")["onUpdate:modelValue"]("direct");
  await submit();
  assert.deepEqual(updated, [["p1", { key: "resume.tone", value: "direct", priority: 70, scope }]]);
});

test("a suggestion says in words what was seen", async () => {
  const { root } = await open([], [suggestion]);
  assert.match(root.text, /岗位地点优先级\s*：?\s*上海/u);
  assert.match(root.text, /3/u);
  assert.doesNotMatch(root.text, /repeated_selection|job_search/u);
});

test("a suggestion can be saved: what goes over the bridge is a plain value", async () => {
  const { root, accepted, click } = await open([], [suggestion]);
  await click(/保存为偏好/u);
  assert.doesNotMatch(root.text, /could not be cloned/u);
  assert.equal(accepted.length, 1);
  assert.deepEqual(accepted[0]![0].value, ["上海"]);
  assert.deepEqual(accepted[0]![0].scope, { kind: "global" });
  assert.equal(accepted[0]![1], "s1");
  assert.match(root.text, /确认偏好变更/u);
});

test("deleting says that the rule goes away, and an old notice does not stay above the question", async () => {
  const { root, click } = await open([view({})]);
  await click(/^停用$/u);
  assert.match(root.text, /停用，可以重新启用/u);
  assert.match(root.byClass("dialog-actions")[0]!.text, /取消/u, "there is no form to go back to");
  await click(/确认并保存/u);
  assert.match(root.text, /已保存/u);
  await click(/^删除$/u);
  assert.match(root.text, /删除后不再生效/u);
  assert.doesNotMatch(root.text, /可以重新启用|已保存/u);
});
