import assert from "node:assert/strict";
import test from "node:test";

import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { Api, Model } from "@earendil-works/pi-ai";
import { fauxProvider } from "@earendil-works/pi-ai/providers/faux";

import { createCooltoAgent } from "../src/agent/create-agent.js";
import {
  contextCompactionBudget, maybeCompactAgentContext,
} from "../src/desktop/main/context-compaction.js";
import { compactionTokens } from "../src/desktop/main/context-compaction-tail.js";

// Models differ in window size, and many report maxTokens equal to the window.
// Compaction must keep every request inside the window the provider enforces.
const user = (text: string, timestamp = 1): AgentMessage =>
  ({ role: "user", content: [{ type: "text", text }], timestamp });
const assistant = (text: string, input = 0, timestamp = 1): AgentMessage => ({
  role: "assistant", content: [{ type: "text", text }], api: "faux", provider: "faux", model: "faux",
  usage: { input, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: input,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
  stopReason: "stop", timestamp,
} as AgentMessage);
const total = (messages: AgentMessage[]) =>
  messages.reduce((sum, message) => sum + compactionTokens(message), 0);
const turns = (count: number, chars: number) => Array.from({ length: count }, (_, index) => [
  user(`Q${index} ${"x".repeat(chars)}`), assistant(`A${index} ${"y".repeat(chars)}`),
]).flat();
const PROMPT = "s".repeat(4_000);

/** Rejects a request over the window, like a provider does. */
function setup(contextWindow: number, maxTokens: number, messages: AgentMessage[], systemPrompt = PROMPT) {
  const faux = fauxProvider({ tokensPerSecond: 0 });
  const model = { ...faux.getModel(), contextWindow, maxTokens } as Model<Api>;
  const agent = createCooltoAgent({ tools: [], systemPrompt }, {
    model, streamFn: faux.provider.streamSimple.bind(faux.provider),
  });
  agent.replaceMessages(messages);
  const requests: number[] = [];
  const models = { completeSimple: async (
    _model: unknown, context: { systemPrompt: string; messages: AgentMessage[] }, options: { maxTokens: number },
  ) => {
    const size = total([user(context.systemPrompt), ...context.messages]) + options.maxTokens;
    requests.push(size);
    return size > contextWindow
      ? { ...assistant(""), stopReason: "error", errorMessage: "maximum context length exceeded" }
      : assistant(`SUMMARY ${requests.length}`);
  } } as never;
  const compact = (extra: object = {}) => maybeCompactAgentContext(agent, { models, model, ...extra });
  return { agent, compact, requests, fixed: compactionTokens(user(systemPrompt)) };
}

for (const [contextWindow, maxTokens] of [
  [8_192, 8_192], [8_192, 4_096], [32_768, 32_768], [32_768, 8_192], [128_000, 128_000], [128_000, 16_384],
] as const) {
  test(`a ${contextWindow} window with ${maxTokens} output tokens gets a budget inside it`, () => {
    const budget = contextCompactionBudget({ contextWindow, maxTokens } as Model<Api>);
    assert.ok(budget.thresholdTokens >= contextWindow * 0.4, `compacts already at ${budget.thresholdTokens}`);
    assert.ok(budget.thresholdTokens < contextWindow, `compacts only at ${budget.thresholdTokens}`);
    assert.ok(budget.keepRecentTokens + budget.summaryTokens < budget.thresholdTokens);
  });

  test(`a long conversation is compacted to fit a ${contextWindow}/${maxTokens} model`, async () => {
    const { agent, compact, requests, fixed } = setup(contextWindow, maxTokens,
      turns(12, Math.floor(contextWindow / 4)));
    assert.equal(await compact(), true, `summary requests of ${requests.join(", ")} tokens were rejected`);
    assert.ok(requests.every((size) => size <= contextWindow));
    const size = fixed + total(agent.getMessages());
    assert.ok(size < contextWindow * 0.9, `${size} tokens left for a ${contextWindow} window`);
    assert.equal(agent.getMessages()[0]?.role, "compactionSummary");
  });
}

test("one message larger than the window does not block the summary", async () => {
  const { agent, compact, requests } = setup(32_768, 32_768, [
    user("长".repeat(60_000)), assistant("好的"), user("继续"), assistant("完成"),
  ]);
  assert.equal(await compact(), true, `summary requests of ${requests.join(", ")} tokens were rejected`);
  assert.equal(JSON.stringify(agent.getMessages().at(-1)).includes("完成"), true);
});

test("large workspace results are dropped when they alone would fill the window", async () => {
  const result = (id: string, toolName: string): AgentMessage[] => [
    { ...assistant(""), stopReason: "toolUse", content: [{ type: "toolCall", id, name: toolName, arguments: {} }] } as AgentMessage,
    { role: "toolResult", toolCallId: id, toolName, content: [{ type: "text", text: "w".repeat(60_000) }],
      isError: false, timestamp: 1 } as AgentMessage,
  ];
  const { agent, compact, fixed } = setup(32_768, 32_768, [
    user("生成简历"), ...result("source", "create_resume_workspace"),
    ...result("workspace", "apply_resume_content"), user("继续"), assistant("完成"),
  ]);
  assert.equal(await compact(), true);
  const size = fixed + total(agent.getMessages());
  assert.ok(size < 32_768 * 0.9, `${size} tokens left for a 32768 window`);
  assert.equal(agent.getMessages().at(-1)?.role, "assistant");
});

test("the instructions sent with every request count toward the kept history", async () => {
  const { agent, compact, fixed } = setup(128_000, 65_536, turns(20, 16_000), "s".repeat(120_000));
  assert.equal(await compact(), true);
  const { thresholdTokens } = contextCompactionBudget({ contextWindow: 128_000, maxTokens: 65_536 } as Model<Api>);
  const size = fixed + total(agent.getMessages());
  assert.ok(size < thresholdTokens, `${size} tokens would be compacted again at ${thresholdTokens}`);
});

test("a compacted conversation is not compacted again before the model answered", async () => {
  const messages = turns(12, 16_000);
  messages[messages.length - 1] = assistant("最近的回复", 110_000);
  const { agent, compact, requests } = setup(128_000, 16_384, messages);
  assert.equal(await compact(), true);
  const [first] = [requests.length];
  assert.equal(await compact(), false, "usage reported before the compaction triggered it again");
  assert.equal(requests.length, first);
  assert.equal(agent.getMessages().filter((message) => message.role === "compactionSummary").length, 1);
});

test("the message about to be sent counts toward the window", async () => {
  const history = [user("你好"), assistant("x", 10_000), ...turns(2, 8_000)];
  assert.equal(await setup(32_768, 8_192, history).compact(), false);
  assert.equal(await setup(32_768, 8_192, history).compact({ incoming: user("长".repeat(9_000)) }), true);
});

test("a short conversation is never summarised, however large the instructions are", async () => {
  const { compact, requests } = setup(32_768, 32_768, [user("你好"), assistant("你好", 30_000)], "s".repeat(110_000));
  assert.equal(await compact(), false);
  assert.deepEqual(requests, []);
});
