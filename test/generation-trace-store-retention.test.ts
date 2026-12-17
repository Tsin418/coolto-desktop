import assert from "node:assert/strict";
import test from "node:test";

import { ResumeGenerationTraceStore } from "../src/resume/performance/generation-trace-store.js";

// The runtime keeps one trace store for the whole desktop session. Completed
// traces must not accumulate without bound; the latest per conversation stays.
test("completed traces are capped while the latest trace per conversation is kept", () => {
  let now = 0;
  const traces = new ResumeGenerationTraceStore({
    now: () => new Date(Date.UTC(2026, 0, 1) + now),
    monotonicNow: () => (now += 5),
  });
  for (let run = 0; run < 500; run += 1) {
    const conversationId = run === 0 ? "first-conversation" : `conversation-${run % 7}`;
    traces.start(conversationId, "model");
    traces.recordToolStarted(conversationId, `call-${run}`, "apply_resume_content");
    traces.recordTool(conversationId, `call-${run}`, "apply_resume_content", "success");
    traces.finish(conversationId, { workspaceStatus: "ready", failed: false });
  }

  const summaries = traces.summaries();
  assert.ok(summaries.length > 0);
  assert.ok(summaries.length <= 100, `kept ${summaries.length} completed traces in memory`);
  assert.ok(traces.latestForConversation("first-conversation"));
  assert.ok(traces.latestForConversation("conversation-3"));
});
