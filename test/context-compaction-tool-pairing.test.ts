import assert from "node:assert/strict";
import test from "node:test";

import type { AgentMessage } from "@earendil-works/pi-agent-core";
import { convertMessages } from "@earendil-works/pi-ai/api/openai-completions";
import { fauxProvider } from "@earendil-works/pi-ai/providers/faux";

import { createCooltoAgent } from "../src/agent/create-agent.js";
import { createOpenAiCompatibleDependencies } from "../src/agent/openai-compatible-runtime.js";
import { maybeCompactAgentContext } from "../src/desktop/main/context-compaction.js";
import { smallWindow } from "./support/small-window-model.js";

// OpenAI-compatible APIs reject a role:"tool" message that does not follow the
// assistant message carrying its tool_call. Compaction keeps the latest
// authoritative tool results, so it must keep their tool calls (and the sibling
// results of those calls) and never start the retained tail at a tool result.
const now = Date.now();
const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };
const user = (text: string): AgentMessage => ({ role: "user", content: [{ type: "text", text }], timestamp: now });
const assistantText = (text: string): AgentMessage => ({ role: "assistant", content: [{ type: "text", text }],
  api: "openai-completions", provider: "deepseek", model: "deepseek-v4-flash", usage, stopReason: "stop",
  timestamp: now } as AgentMessage);
const assistantCalls = (...calls: Array<[string, string]>): AgentMessage => ({
  ...(assistantText("") as object), stopReason: "toolUse",
  content: calls.map(([id, name]) => ({ type: "toolCall", id, name, arguments: {} })),
} as AgentMessage);
const toolResult = (id: string, name: string, text: string): AgentMessage => ({ role: "toolResult",
  toolCallId: id, toolName: name, content: [{ type: "text", text }], isError: false, timestamp: now } as AgentMessage);
const models = { completeSimple: async () => assistantText("SUMMARY") } as never;

async function compact(messages: AgentMessage[]): Promise<AgentMessage[]> {
  const faux = fauxProvider({ tokensPerSecond: 0 });
  const agent = createCooltoAgent({ tools: [] }, {
    model: faux.getModel(), streamFn: faux.provider.streamSimple.bind(faux.provider),
  });
  agent.replaceMessages(messages);
  // 16,000 tokens for the conversation, of which the recent tail takes 12,000.
  assert.equal(await maybeCompactAgentContext(agent, { models, model: smallWindow(faux.getModel(), agent) }), true);
  return agent.getMessages();
}

function assertEveryToolResultFollowsItsCall(kept: AgentMessage[]): void {
  const open = new Set<string>();
  for (const message of kept) {
    if (message.role === "assistant") {
      open.clear();
      for (const part of message.content) if (part.type === "toolCall") open.add(part.id);
    } else if (message.role === "toolResult") {
      assert.ok(open.has(message.toolCallId), `tool result ${message.toolCallId} has no preceding tool call`);
    } else {
      open.clear();
    }
  }
  const { model } = createOpenAiCompatibleDependencies();
  const llmMessages = kept.flatMap((message) => message.role === "compactionSummary"
    ? [user(message.summary)] : [message]);
  const roles = convertMessages(model as never, { systemPrompt: "s", messages: llmMessages as never },
    {} as never).map((message: { role: string }) => message.role);
  roles.forEach((role: string, index: number) => {
    if (role === "tool") assert.ok(["assistant", "tool"].includes(roles[index - 1]!), `payload roles ${roles.join(",")}`);
  });
}

test("an authoritative tool result is kept together with its assistant tool call", async () => {
  const kept = await compact([
    user("帮我生成简历"),
    assistantCalls(["call-source", "create_resume_workspace"]),
    toolResult("call-source", "create_resume_workspace", "{\"candidateId\":\"c1\"}"),
    assistantText("a".repeat(70_000)),
    user("b".repeat(20_000)),
    assistantText("latest"),
  ]);
  assertEveryToolResultFollowsItsCall(kept);
  assert.ok(kept.some((message) => message.role === "toolResult" && message.toolCallId === "call-source"));
  assert.equal(kept.at(-1)?.role, "assistant");
});

test("a kept parallel tool call keeps all of its sibling results", async () => {
  const kept = await compact([
    user("准备简历"),
    assistantCalls(["call-profile", "get_user_profile"], ["call-jd", "get_jd"]),
    toolResult("call-profile", "get_user_profile", "{}"),
    toolResult("call-jd", "get_jd", "{\"title\":\"PM\"}"),
    assistantText("c".repeat(70_000)),
    user("继续"),
    assistantText("ok"),
  ]);
  assertEveryToolResultFollowsItsCall(kept);
  const results = kept.flatMap((message) => message.role === "toolResult" ? [message.toolCallId] : []);
  assert.deepEqual(results, ["call-profile", "call-jd"]);
});

test("the retained tail never starts at a tool result", async () => {
  const kept = await compact([
    user("d".repeat(60_000)),
    assistantCalls(["call-read", "read_material"]),
    toolResult("call-read", "read_material", "e".repeat(30_000)),
    toolResult("call-read-2", "read_material", "orphan from a damaged transcript"),
    assistantText("f".repeat(20_000)),
  ]);
  assertEveryToolResultFollowsItsCall(kept);
  assert.notEqual(kept[1]?.role, "toolResult");
});
