// Pressing Stop could leave the platform's English "This operation was aborted" in the chat, as a failure.
import assert from "node:assert/strict";
import test, { after } from "node:test";

import {
  contextFor, conversationRuntime, fauxAgent, newConversationStore, pause, removeConversationRunFiles, reply,
} from "./support/conversation-run-harness.js";

const { createAssistantMessageEventStream, fauxAssistantMessage } = await import("@earendil-works/pi-ai");
const { fauxProvider } = await import("@earendil-works/pi-ai/providers/faux");
const { createCooltoAgent } = await import("../src/agent/create-agent.js");

after(removeConversationRunFiles);

/** A service whose request breaks off under the Stop and calls that an error. */
function brokenByStop() {
  const model = fauxProvider().getModel();
  return createCooltoAgent({ tools: [] }, { model, streamFn: (_model, _context, options) => {
    const stream = createAssistantMessageEventStream();
    const partial = { ...fauxAssistantMessage("先说结论"), timestamp: Date.now() };
    stream.push({ type: "start", partial });
    options?.signal?.addEventListener("abort", () => {
      stream.push({ type: "error", reason: "error",
        error: { ...partial, stopReason: "error", errorMessage: "This operation was aborted" } });
      stream.end();
    });
    return stream;
  } });
}

async function chat(agent: unknown, overrides: object = {}) {
  const store = newConversationStore();
  const { id } = await store.create();
  return { store, id, runtime: conversationRuntime(() => contextFor(agent, overrides), store) };
}

test("an answer stopped while the request breaks off is stopped, not failed, also when the chat is opened again", async () => {
  const agent = brokenByStop();
  const events: string[] = [];
  agent.subscribe((event) => { events.push(event.type); });
  const { store, id, runtime } = await chat(agent);
  const running = runtime.prompt({ conversationId: id, text: "哪个岗位适合我？" });
  await pause(200);
  runtime.stop();
  const detail = await running;

  assert.ok(!events.includes("run.failed"), events.join());
  const reopened = await store.get(id);
  for (const shown of [detail, reopened]) {
    assert.equal(shown.lastRun?.status, "cancelled");
    assert.ok(!shown.messages.some((message) => message.unfinished), "shown as broken off by a failure");
    assert.doesNotMatch(JSON.stringify(shown), /This operation was aborted/u);
  }
});

test("a step that the Stop cuts off with an AbortError ends the run as stopped instead of throwing", async () => {
  const { agent } = fauxAgent([reply("好的")]);
  let stop = () => {};
  let reads = 0;
  // The first read loads the chat; the second one belongs to the run.
  const { store, id, runtime } = await chat(agent, { refreshProfilePreferenceContext: async () => {
    if (++reads < 2) return;
    stop();
    throw new DOMException("This operation was aborted", "AbortError");
  } });
  stop = () => runtime.stop();
  const detail = await runtime.prompt({ conversationId: id, text: "继续" });
  assert.equal(detail.lastRun?.status, "cancelled");
  assert.equal((await store.get(id)).lastRun?.status, "cancelled");
});

test("control: an AbortError without a Stop is still a failure", async () => {
  const { agent } = fauxAgent([reply("好的")]);
  let reads = 0;
  const { id, runtime } = await chat(agent, { refreshProfilePreferenceContext: async () => {
    if (++reads >= 2) throw new DOMException("This operation was aborted", "AbortError");
  } });
  await assert.rejects(runtime.prompt({ conversationId: id, text: "继续" }), /aborted/u);
});
