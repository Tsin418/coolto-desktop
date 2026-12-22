import assert from "node:assert/strict";
import test from "node:test";

import type { AgentMessage } from "@earendil-works/pi-agent-core";

import { compactResumeGenerationContext } from "../src/agent/context-policy.js";

// A chat that once generated a resume keeps its source snapshot. Later requests in that chat
// (and the Agent tasks bound to it) read JDs and experiences of their own.
test("reads of a later request reach the model although an earlier one created a resume", async () => {
  const messages = [
    user("根据这个岗位生成简历", 1),
    ...toolTurn("create_resume_workspace", "source-1", "locked-source", 2),
    ...toolTurn("apply_resume_content", "workspace-1", "finished-resume", 4),
    user("为这场面试准备简报", 6),
    ...toolTurn("get_jd", "jd-1", "jd-for-the-briefing", 7),
    ...toolTurn("get_experience", "experience-1", "experience-for-the-briefing", 9),
    ...toolTurn("search_jds", "search-1", "jd-search-for-the-briefing", 11),
  ];
  const sent = JSON.stringify(await compactResumeGenerationContext(messages));
  assert.match(sent, /jd-for-the-briefing/u);
  assert.match(sent, /experience-for-the-briefing/u);
  assert.match(sent, /jd-search-for-the-briefing/u);
});

test("a snapshot of the same request still replaces the reads that led to it", async () => {
  const sent = JSON.stringify(await compactResumeGenerationContext([
    user("第一份简历", 1),
    ...toolTurn("create_resume_workspace", "source-1", "first-source", 2),
    user("再按另一个岗位生成一份", 4),
    ...toolTurn("get_jd", "jd-2", "second-jd-detail", 5),
    ...toolTurn("create_resume_workspace", "source-2", "second-source", 7),
  ]));
  assert.doesNotMatch(sent, /second-jd-detail/u);
  assert.match(sent, /second-source/u);
});

function user(text: string, timestamp: number): AgentMessage {
  return { role: "user", content: [{ type: "text", text }], timestamp } as AgentMessage;
}

function toolTurn(toolName: string, id: string, text: string, timestamp: number): AgentMessage[] {
  return [
    { role: "assistant", content: [{ type: "toolCall", id, name: toolName, arguments: {} }],
      stopReason: "toolUse", timestamp } as unknown as AgentMessage,
    { role: "toolResult", toolName, toolCallId: id, content: [{ type: "text", text }],
      isError: false, timestamp: timestamp + 1 } as AgentMessage,
  ];
}
