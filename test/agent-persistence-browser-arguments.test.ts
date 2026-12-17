import assert from "node:assert/strict";
import test from "node:test";

import type { AgentMessage } from "@earendil-works/pi-agent-core";

import { sanitizeAgentMessagesForPersistence } from "../src/agent/persistence-policy.js";

function assistantCalls(calls: Array<[string, Record<string, unknown>]>): AgentMessage[] {
  return [{
    role: "assistant",
    content: calls.map(([name, args], index) => ({
      type: "toolCall", id: `call-${index}`, name, arguments: args,
    })),
    timestamp: 1,
  }] as unknown as AgentMessage[];
}

function persistedArguments(messages: AgentMessage[]): Array<Record<string, unknown>> {
  const [message] = sanitizeAgentMessagesForPersistence(messages);
  return (message as { content: Array<{ arguments: Record<string, unknown> }> })
    .content.map((part) => part.arguments);
}

test("values typed into browser fields do not persist in assistant tool calls", () => {
  const messages = assistantCalls([
    ["browser_fill_field", { fillId: "f-12", value: "Expected salary 400k, H-1B transfer" }],
    ["browser_select_option", { fillId: "f-13", value: "Hispanic or Latino" }],
    ["browser_recruiting_form_fill", { fillId: "f-14", value: "private@example.com" }],
    ["browser_query_elements", { text: "Jane Private Doe", selector: "[value='400k']", limit: 5 }],
    ["browser_wait_for", { kind: "text", value: "Jane Private Doe", timeoutMs: 500 }],
    ["browser_start_review", { note: "salary 400k" }],
    ["request_write_access", { reason: "fill H-1B status for Jane" }],
    ["browser_navigate", { url: "https://jobs.example/search?q=jane%40example.com" }],
  ]);
  const serialized = JSON.stringify(sanitizeAgentMessagesForPersistence(messages));
  assert.doesNotMatch(serialized, /400k|H-1B|Hispanic|private@example|Jane|jane%40/u);
  assert.match(JSON.stringify(messages), /400k/u, "in-memory messages stay untouched");
});

test("browser tool call identifiers and flags survive redaction", () => {
  const args = persistedArguments(assistantCalls([
    ["browser_fill_field", { fillId: "f-12", value: "secret" }],
    ["browser_drag", { sourceFillId: "f-1", targetFillId: "f-2" }],
    ["browser_wait_for", { kind: "load", timeoutMs: 500 }],
    ["browser_snapshot", { includeScreenshot: true }],
    ["browser_select_tab", { tabId: "tab-3" }],
  ]));
  assert.equal(args[0]?.fillId, "f-12");
  assert.notEqual(args[0]?.value, "secret");
  assert.equal(args[1]?.sourceFillId, "f-1");
  assert.equal(args[1]?.targetFillId, "f-2");
  assert.deepEqual(args[2], { kind: "load", timeoutMs: 500 });
  assert.deepEqual(args[3], { includeScreenshot: true });
  assert.deepEqual(args[4], { tabId: "tab-3" });
});

test("non-browser tool call arguments are not redacted", () => {
  const args = persistedArguments(assistantCalls([
    ["search_experiences", { query: "Kafka migration" }],
  ]));
  assert.deepEqual(args[0], { query: "Kafka migration" });
});
