import assert from "node:assert/strict";
import test from "node:test";

import type { AgentMessage } from "@earendil-works/pi-agent-core";
import { fauxAssistantMessage, fauxProvider } from "@earendil-works/pi-ai/providers/faux";

import { createCooltoAgent } from "../src/agent/create-agent.js";
import { maybeCompactAgentContext } from "../src/desktop/main/context-compaction.js";
import { smallWindow } from "./support/small-window-model.js";

// Compaction replaces older history with a role:"compactionSummary" message.
// pi-agent-core's default message conversion drops that role, so the agent must
// use pi's convertToLlm, which turns the summary into model context.
const now = Date.now();
const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };
const user = (text: string): AgentMessage => ({ role: "user", content: [{ type: "text", text }], timestamp: now });
const assistant = (text: string): AgentMessage => ({ role: "assistant", content: [{ type: "text", text }],
  api: "openai-completions", provider: "deepseek", model: "deepseek-v4-flash", usage, stopReason: "stop",
  timestamp: now } as AgentMessage);

test("the compaction summary reaches the model on the next prompt", async () => {
  const faux = fauxProvider({ tokensPerSecond: 0 });
  let seen = "";
  faux.setResponses([(context: { messages: unknown[] }) => {
    seen = JSON.stringify(context.messages);
    return fauxAssistantMessage("ok");
  }] as never);
  const agent = createCooltoAgent({ tools: [] }, {
    model: faux.getModel(), streamFn: faux.provider.streamSimple.bind(faux.provider),
  });
  agent.replaceMessages([user("x".repeat(40_000)), assistant("y".repeat(40_000)),
    user("z".repeat(10_000)), assistant("recent reply")]);
  const models = { completeSimple: async () => assistant("SUMMARY-MARKER: user wants a PM resume") } as never;

  assert.equal(await maybeCompactAgentContext(agent, { models, model: smallWindow(faux.getModel(), agent) }), true);
  assert.equal(agent.getMessages()[0]?.role, "compactionSummary");
  await agent.prompt("继续");

  assert.ok(seen.includes("SUMMARY-MARKER"), "the model never saw the compaction summary");
  assert.ok(seen.includes("recent reply"));
});
