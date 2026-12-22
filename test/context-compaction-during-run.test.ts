import assert from "node:assert/strict";
import test from "node:test";

import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { Context } from "@earendil-works/pi-ai";

import { compactionTokens } from "../src/desktop/main/context-compaction-tail.js";
import {
  contextFor, conversationRuntime, fauxAgent, newConversationStore, removeConversationRunFiles, reply,
} from "./support/conversation-run-harness.js";

// Compaction only looked at the conversation before a message was sent. One request with many
// tool calls then outgrew the model's window on its own and ended in the service's raw error.
test.after(removeConversationRunFiles);
const { fauxToolCall } = await import("@earendil-works/pi-ai/providers/faux");

const WINDOW = 32_000;
const REQUEST = "比较这二十个岗位，最后告诉我哪个最合适";
const size = (messages: readonly unknown[]) =>
  messages.reduce<number>((sum, message) => sum + compactionTokens(message as AgentMessage), 0);

/** `rounds` tool calls of about 3,000 tokens each, then an answer, on a model that enforces its window. */
async function run(rounds: number, over: { summary?: () => Promise<unknown>; resultChars?: number } = {}) {
  const requests: AgentMessage[][] = [];
  const answer = (index: number) => async (context: Context) => {
    requests.push(structuredClone(context.messages) as AgentMessage[]);
    if (size(context.messages) > WINDOW) {
      return { ...await reply("")(), stopReason: "error" as const, errorMessage: "maximum context length exceeded" };
    }
    return index < rounds
      ? reply(fauxToolCall("get_jd", { index }), { stopReason: "toolUse" })()
      : reply("第 7 个最合适。")();
  };
  const { faux, agent } = fauxAgent(Array.from({ length: rounds + 1 }, (_, index) => answer(index)), { tools: [{
    name: "get_jd", label: "jd", description: "jd", parameters: { type: "object", properties: {} },
    execute: async (_id: string, input: { index: number }) => ({ details: undefined,
      content: [{ type: "text", text: `岗位 ${input.index} ${"x".repeat(over.resultChars ?? 12_000)}` }] }),
  }] as never });
  const summaries: number[] = [];
  const models = { completeSimple: over.summary ?? (async () => {
    summaries.push(requests.length);
    return reply(`已读过的岗位（第 ${summaries.length} 次小结）`)();
  }) };
  const store = newConversationStore();
  const { id } = await store.create();
  const runtime = conversationRuntime(() => contextFor(agent, {
    compaction: { models, model: { ...faux.getModel(), contextWindow: WINDOW, maxTokens: 4_000 } },
  }), store);
  const prompt = runtime.prompt({ conversationId: id, text: REQUEST });
  return { prompt, requests, summaries, agent, store, id };
}

test("a run with many tool calls goes on after its own results outgrow the window", async () => {
  const { prompt, requests, summaries, agent, store, id } = await run(20);
  const detail = await prompt;
  assert.equal(requests.length, 21, "every tool call ran once and the answer came");
  assert.ok(summaries.length >= 2 && summaries.length <= 5, `${summaries.length} summaries`);
  assert.ok(requests.every((messages) => size(messages) <= WINDOW));
  for (const messages of requests) {
    assert.ok(JSON.stringify(messages).includes(REQUEST), "the model lost what the user asked for");
    const calls = new Set(messages.flatMap((message) => message.role === "assistant"
      ? message.content.flatMap((part) => part.type === "toolCall" ? [part.id] : []) : []));
    assert.ok(messages.every((message) => message.role !== "toolResult" || calls.has(message.toolCallId)));
  }
  assert.match(JSON.stringify(requests.at(-1)), /岗位 19 /u, "the newest result stays word for word");
  assert.deepEqual(detail.messages.map(({ role, content }) => [role, content]),
    [["user", REQUEST], ["assistant", "第 7 个最合适。"]]);
  // The next message starts from the shortened transcript, also after a relaunch.
  assert.ok(size(agent.getMessages()) < WINDOW);
  assert.equal((await newConversationStore().loadMessages(id))[0]?.role, "compactionSummary");
  assert.equal((await store.get(id)).messages.length, 2);
});

test("a short run asks for no summary", async () => {
  const { prompt, summaries } = await run(3);
  await prompt;
  assert.deepEqual(summaries, []);
});

test("a failing summary does not break the run, and is not repeated without end", async () => {
  let asked = 0;
  const { prompt, requests } = await run(20, { resultChars: 5_300, summary: async () => { asked += 1; throw new Error("503"); } });
  await prompt;
  assert.equal(requests.length, 21);
  assert.equal(asked, 5);
});
