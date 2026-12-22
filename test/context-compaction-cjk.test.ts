import assert from "node:assert/strict";
import test from "node:test";

import type { AgentMessage } from "@earendil-works/pi-agent-core";
import { fauxProvider } from "@earendil-works/pi-ai/providers/faux";

import { createCooltoAgent } from "../src/agent/create-agent.js";
import { maybeCompactAgentContext } from "../src/desktop/main/context-compaction.js";
import { textTokens } from "../src/desktop/main/context-compaction-tail.js";
import { smallWindow } from "./support/small-window-model.js";

// The compaction trigger uses provider-reported usage, but the kept tail used
// pi's chars/4 estimate, which counts a Chinese character as a quarter token.
// A Chinese conversation then "fits" the tail budget and nothing is dropped.
const zh = (count: number) => "负责简历投递数据分析与增长实验".repeat(Math.ceil(count / 15)).slice(0, count);
const usage = (input: number) => ({ input, output: 200, cacheRead: 0, cacheWrite: 0, totalTokens: input + 200,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } });
const message = (role: "user" | "assistant", text: string, input = 0): AgentMessage => (role === "user"
  ? { role, content: [{ type: "text", text }], timestamp: Date.now() }
  : { role, content: [{ type: "text", text }], api: "openai-completions", provider: "deepseek", model: "m",
      usage: usage(input), stopReason: "stop", timestamp: Date.now() }) as AgentMessage;
const models = { completeSimple: async () => message("assistant", "SUMMARY") } as never;

function agentWith(messages: AgentMessage[]) {
  const faux = fauxProvider({ tokensPerSecond: 0 });
  const agent = createCooltoAgent({ tools: [] }, {
    model: faux.getModel(), streamFn: faux.provider.streamSimple.bind(faux.provider),
  });
  // What a provider reports for a request contains the instructions.
  const instructions = textTokens(agent.instructionText);
  agent.replaceMessages(messages.map((item) => item.role === "assistant" && item.usage.input > 0
    ? { ...item, usage: usage(item.usage.input + instructions) } : item));
  return { agent, model: smallWindow(faux.getModel(), agent) };
}

test("compacting a Chinese conversation keeps a tail within the token budget", async () => {
  // About 30k Chinese characters; the provider reports 18k prompt tokens for them.
  const messages = [message("user", zh(6000)), message("assistant", zh(6000)), message("user", zh(6000)),
    message("assistant", zh(6000)), message("user", zh(5900)), message("assistant", "好的", 18_000)];
  const { agent, model } = agentWith(messages);
  // 16,000 tokens for the conversation, of which the recent tail takes 12,000.
  assert.equal(await maybeCompactAgentContext(agent, { models, model }), true);

  const kept = agent.getMessages().filter((item) => item.role !== "compactionSummary");
  const keptChars = kept.reduce((total, item) =>
    total + JSON.stringify("content" in item ? item.content : "").length, 0);
  assert.ok(kept.length < messages.length, `compaction kept all ${kept.length} messages`);
  assert.ok(keptChars <= 12_500, `kept ${keptChars} Chinese characters for a 12,000-token tail`);
  assert.equal(kept.at(-1)?.role, "assistant");
});

test("Chinese text after the last provider usage counts toward the compaction trigger", async () => {
  // Usage says 8k for the history; the 9,000 Chinese characters typed since then push past 16k.
  const { agent, model } = agentWith([message("user", zh(100)), message("assistant", "好的", 8_000),
    message("user", zh(9000))]);
  assert.equal(await maybeCompactAgentContext(agent, { models, model }), true);
});

test("an English conversation under the threshold is left alone", async () => {
  const { agent, model } = agentWith([message("user", "x".repeat(40_000)), message("assistant", "ok")]);
  assert.equal(await maybeCompactAgentContext(agent, { models, model }), false);
  assert.equal(agent.getMessages().length, 2);
});
