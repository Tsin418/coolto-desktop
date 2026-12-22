import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import type { AgentMessage } from "@earendil-works/pi-agent-core";

import { projectConversationMessages } from "../src/desktop/main/conversation-presentation.js";
import { loadComponent, mountSfc, registerSfc } from "./support/tracker-sfc.js";

registerSfc(["ChatMessage"]);
const ChatMessage = await loadComponent("ChatMessage");
const { setLocale, translate } = await import(new URL("../src/desktop/renderer/src/i18n/locale.ts", import.meta.url).href);

const answer = (stopReason: string) => ({ role: "assistant", timestamp: 2, stopReason,
  content: [{ type: "text", text: "3. 准备业务题：如果某个渠道的" }] }) as unknown as AgentMessage;

// An answer that hit the length limit of the model ended in the middle of a sentence, and nothing
// said why or what to do.
test("an answer cut off by the length limit is marked", () => {
  assert.equal(projectConversationMessages([answer("length")])[0]?.cutOff, true);
  assert.equal(projectConversationMessages([answer("stop")])[0]?.cutOff, undefined);
});

test("the mark says what happened and how to go on, in both languages", () => {
  const message = { id: "a", role: "assistant", content: "如果某个渠道的", createdAt: "2026-12-23T00:00:00.000Z",
    completedAt: "2026-12-23T00:00:05.000Z" };
  const text = (over: object) => {
    const view = mountSfc(ChatMessage, { message: { ...message, ...over } });
    try { return view.root.text; } finally { view.unmount(); }
  };
  assert.match(text({ cutOff: true }), /没有写完.*发送“继续”/u);
  assert.doesNotMatch(text({}), /没有写完/u);
  setLocale("en-US");
  const source = "这条回答达到了模型一次能写的长度上限，没有写完。发送“继续”可以接着写。";
  try { assert.match(translate(source), /cut off.*Send “continue”/u); } finally { setLocale("zh-CN"); }
});

// A slow model shows its first word after half a minute. Until then only the stop button said that
// anything was happening.
test("while the model has not said anything yet, the chat shows that it is working", () => {
  const source = readFileSync(new URL("../src/desktop/renderer/src/app/AppChatWorkspace.vue", import.meta.url), "utf8");
  const live = source.slice(source.indexOf("<article"), source.indexOf("</article>"));
  assert.match(live, /v-if="toolRuns\.length \|\| streamingText \|\| \(running && !pendingApproval\)"/u);
  assert.match(live, /v-if="!toolRuns\.length && !streamingText"[^>]*>\{\{ \$t\('正在处理'\) \}\}/u);
});
