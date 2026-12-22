import assert from "node:assert/strict";
import test from "node:test";

import {
  contextFor, conversationRuntime, fauxAgent, newConversationStore, removeConversationRunFiles, reply,
} from "./support/conversation-run-harness.js";
import { wrapInternalPrompt } from "../src/agent/internal-prompt.js";
import { userMessageTexts } from "../src/desktop/main/mail-connections/user-message-texts.js";
import { resolveResumeProfilePreferenceContext } from "../src/desktop/main/profile-preference-context.js";
import { createPreferenceSnapshot } from "../src/desktop/main/preference/preference-sync-mapping.js";
import type { PreferenceMutationInputV1, PreferenceV1 } from "../src/preference/types.js";

// A confirmed preference only changed a hash on the resume workspace. The model never got its
// value unless it happened to call a tool, so the next resume was written as if there was none.
test.after(removeConversationRunFiles);

const OWNER = "owner-a";
const at = (minute: number) => `2026-12-01T00:${String(minute).padStart(2, "0")}:00.000Z`;
const preference = (id: string, input: Omit<PreferenceMutationInputV1, "priority">, minute = 0): PreferenceV1 =>
  createPreferenceSnapshot(OWNER, id, { ...input, priority: 50 } as PreferenceMutationInputV1, at(minute));

async function conversation(
  saved: PreferenceV1[],
  resumeDefaults?: { language: string | null; style: string | null },
) {
  const store = newConversationStore();
  const used: string[] = [];
  let seen = "";
  const { faux, agent } = fauxAgent([]);
  const context = contextFor(agent, {
    preferences: { listPreferences: async () => saved.filter((item) => item.status === "active") },
    preferenceSuggestions: { recordUse: async (id: string) => { used.push(id); } },
    profilePreferenceAuthority: {
      targetFingerprint: null, resolution: { context: { ownerId: OWNER } },
      ...(resumeDefaults ? { resumeDefaults } : {}),
    },
  });
  const runtime = conversationRuntime(() => context, store);
  const { id } = await store.create();
  const answer = () => faux.setResponses([async (input: { messages: Array<{ role: string; content: unknown }> }) => {
    seen = JSON.stringify(input.messages.findLast(({ role }) => role === "user")!.content);
    return reply("好的。")();
  }] as never);
  answer();
  return { runtime, id, answer, used, seen: () => seen };
}

async function chat(...options: Parameters<typeof conversation>) {
  const { runtime, id, answer, used, seen } = await conversation(...options);
  const ask = async (text: string) => {
    answer();
    const detail = await runtime.prompt({ conversationId: id, text });
    assert.equal(detail.messages.findLast(({ role }) => role === "user")!.content, text,
      "the user sees only what was typed");
    return seen();
  };
  return { ask, used };
}

test("the model gets the confirmed preferences with the message, once", async () => {
  const saved = [
    preference("p1", { key: "resume.tone", value: "direct", scope: { kind: "global" } }),
    preference("p2", { key: "resume.avoid_terms", value: ["赋能", "抓手"], scope: { kind: "resume" } }),
    preference("p3", { key: "job_search.location_priority", value: ["上海", "杭州"], scope: { kind: "job_search" } }),
    preference("p4", { key: "job_search.work_mode", value: "remote", scope: { kind: "global" } }),
  ];
  const { ask, used } = await chat(saved);
  const first = await ask("请为岗位生成简历");
  assert.match(first, /confirmed_preferences/u);
  assert.match(first, /resume\.tone: direct/u);
  assert.match(first, /resume\.avoid_terms: 抓手、赋能/u);
  assert.match(first, /job_search\.location_priority: 上海 > 杭州/u);
  assert.match(first, /job_search\.work_mode: remote/u);
  assert.deepEqual(used.sort(), ["p1", "p2", "p3", "p4"], "the dialog counts real use");
  assert.doesNotMatch(await ask("继续"), /confirmed_preferences/u, "unchanged preferences are not repeated");
});

test("a changed, disabled or removed preference reaches the next message", async () => {
  const saved = [preference("p1", { key: "resume.tone", value: "direct", scope: { kind: "global" } })];
  const { ask } = await chat(saved);
  assert.match(await ask("你好"), /resume\.tone: direct/u);
  saved[0] = preference("p1", { key: "resume.tone", value: "restrained", scope: { kind: "global" } }, 5);
  assert.match(await ask("你好"), /resume\.tone: restrained/u);
  saved.length = 0;
  const gone = await ask("你好");
  assert.match(gone, /confirmed_preferences/u);
  assert.match(gone, /none/u);
  assert.doesNotMatch(await ask("你好"), /confirmed_preferences/u);
});

test("nothing is added while the user has no preference", async () => {
  const { ask } = await chat([]);
  assert.doesNotMatch(await ask("你好"), /confirmed_preferences/u);
});

// "默认语言" and "默认风格" in the profile were stored and never used by anything.
test("the resume defaults of the profile reach the model unless they are the standard ones", async () => {
  const changed = await (await chat([], { language: "en-US", style: "restrained" })).ask("生成简历");
  assert.match(changed, /resume\.language: en-US/u);
  assert.match(changed, /resume\.tone: restrained/u);
  const standard = await (await chat([], { language: "zh-CN", style: "standard" })).ask("生成简历");
  assert.doesNotMatch(standard, /confirmed_preferences/u);
});

test("a tone the user confirmed as a preference wins over the profile default", async () => {
  const saved = [preference("p1", { key: "resume.tone", value: "direct", scope: { kind: "global" } })];
  const seen = await (await chat(saved, { language: null, style: "restrained" })).ask("生成简历");
  assert.match(seen, /resume\.tone: direct/u);
  assert.doesNotMatch(seen, /restrained/u);
});

test("the profile defaults are read together with the preferences", async () => {
  const context = await resolveResumeProfilePreferenceContext(OWNER, "s", {
    getUserProfile: async () => ({
      careerTargets: [], entityVersion: 1, preferredLanguage: "en-US", resumeStyle: "direct",
    }),
  }, { listPreferences: async () => [] } as never);
  assert.deepEqual(context.resumeDefaults, { language: "en-US", style: "direct" });
});

// The first message of an Agent task is the app's own. With a preference saved it no longer ended
// with its closing tag, so the chat showed the whole instruction as if the user had typed it.
test("a prompt of the app stays hidden when the preferences follow it", async () => {
  const saved = [preference("p1", { key: "resume.tone", value: "restrained", scope: { kind: "global" } })];
  const { runtime, id, seen } = await conversation(saved);
  const detail = await runtime.prompt({ conversationId: id, text: wrapInternalPrompt("taskId=secret-id") });
  assert.match(seen(), /secret-id[\s\S]*resume\.tone: restrained/u, "the model gets both");
  assert.deepEqual(detail.messages.map(({ role }) => role), ["assistant"]);
  assert.doesNotMatch(JSON.stringify(detail), /secret-id/u);
});

test("a prompt of the app with preferences behind it is not taken for something the user wrote", () => {
  const user = (content: string) => ({ role: "user" as const, content, timestamp: 1 });
  const block = "\n\n<confirmed_preferences>\n- resume.tone: restrained\n</confirmed_preferences>";
  assert.deepEqual(userMessageTexts([user(wrapInternalPrompt("内部指令") + block), user("你好" + block)]), ["你好" + block]);
});
