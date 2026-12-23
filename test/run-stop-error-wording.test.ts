import assert from "node:assert/strict";
import test from "node:test";

import {
  isTransientModelError, MODEL_TRANSIENT_ERROR, OUTPUT_REPETITION_ERROR, outputRepetitionError,
  TURN_GOVERNOR_ERROR, turnGovernorError,
} from "../src/agent/agent-errors.js";
import { createTurnGovernor } from "../src/agent/turn-governor.js";
import { createRunTerminal } from "../src/desktop/main/agent-run-terminal.js";
import { setLocale, translate } from "../src/desktop/renderer/src/i18n/locale.js";
import { conversation, installChatApi, mountChatSession, summary } from "./support/chat-session-harness.js";

const GOVERNOR = (["same_tool_outcome", "same_tool_sequence", "repeated_tool_errors", "maximum_turns",
  "maximum_phase_turns", "maximum_total_turns", "terminal_model_failure"] as const).map(turnGovernorError);
const ALL = [...GOVERNOR, OUTPUT_REPETITION_ERROR, TURN_GOVERNOR_ERROR, MODEL_TRANSIENT_ERROR,
  outputRepetitionError("repeated_cycle"), outputRepetitionError("narrative_limit")];
const KEPT = "已保留最近一次有效草稿。";

test("the agent does not promise a draft it knows nothing about", () => {
  for (const text of ALL) assert.doesNotMatch(text, /草稿/u, text);
});

test("a lost connection points at the network and the service address", () => {
  assert.match(MODEL_TRANSIENT_ERROR, /检查网络.*「设置 → AI 接口」.*接口地址/u);
  for (const text of ["terminated", "Connection error.", "socket hang up", "Request timed out."]) {
    assert.equal(isTransientModelError(text), true, text);
  }
  assert.equal(isTransientModelError(MODEL_TRANSIENT_ERROR), false);
});

test("a kept draft is mentioned exactly when the conversation has one", async () => {
  const { api } = installChatApi();
  const { chat, unmount } = await mountChatSession();
  const failWith = async (error: string, draft: boolean) => {
    api.conversations.list = async () => [draft
      ? { ...summary("A"), activeResumeArtifactId: "draft-1" } : summary("A")] as never;
    api.agent.prompt = async () => { throw new Error(error); };
    await chat.send("继续");
    return chat.runError.value;
  };
  api.conversations.get = async (id) => conversation(id);
  await chat.selectConversation("A");
  for (const text of ALL) {
    assert.equal(await failWith(text, false), text);
    assert.equal(await failWith(text, true), `${text}\n${KEPT}`);
  }
  assert.equal(await failWith("模型服务暂时出错，请稍后再试。", true), "模型服务暂时出错，请稍后再试。");
  unmount();
});

test("these messages have an English version", () => {
  setLocale("en-US");
  try {
    for (const text of [...ALL, KEPT]) assert.doesNotMatch(translate(text), /[一-鿿]/u, text);
  } finally { setLocale("zh-CN"); }
});

test("numbers that merely contain 402 do not count as an empty balance", () => {
  const terminal = (text: string) => createRunTerminal({ cancelled: false, error: new Error(text) }).message ?? "";
  assert.doesNotMatch(terminal("upstream error 40200"), /余额/u);
  assert.match(terminal("402: Payment Required"), /余额/u);
  const stops = (errorMessage: string) => createTurnGovernor().evaluate({
    message: { role: "assistant", stopReason: "error", errorMessage, content: [] }, toolResults: [], newMessages: [],
  } as never);
  assert.equal(stops("upstream error 40200"), false);
  assert.equal(stops("402: Payment Required"), true);
});

test("the saved outcome of a run mentions a draft only when there is one", () => {
  const message = (input: { cancelled?: boolean; error?: string; artifactId?: string }) => createRunTerminal({
    cancelled: input.cancelled ?? false,
    ...(input.error ? { error: new Error(input.error) } : {}),
    ...(input.artifactId ? { artifactId: input.artifactId } : {}),
  }).message;
  const artifactId = "draft-1";
  const stalled = turnGovernorError("maximum_turns");
  const expected: Array<[string | null, string]> = [
    [message({ cancelled: true }), "本次运行已停止。"],
    [message({ cancelled: true, artifactId }), "本次运行已停止；最近一次有效草稿已保留。"],
    [message({ error: stalled }), "任务因连续无有效进展而停止。"],
    [message({ error: stalled, artifactId }), "任务因连续无有效进展而停止；最近一次有效草稿已保留。"],
    [message({ error: "402: Insufficient Balance" }), "模型服务账户余额不足，本次任务未完成。充值后可以继续。"],
    [message({ error: "尚未配置" }), "任务未完成，可以重试。"],
    [message({ error: "network down" }), "任务因网络或服务暂时不可用而中断，可以稍后继续。"],
    [createRunTerminal({ cancelled: false, workspaceStatus: "needs_user_decision" }).message,
      "任务正在等待你补充信息，请查看对话中的最后一个问题。"],
  ];
  for (const [actual, text] of expected) assert.equal(actual, text);
  setLocale("en-US");
  try {
    for (const [, text] of expected) assert.doesNotMatch(translate(text), /[一-鿿]/u, text);
  } finally { setLocale("zh-CN"); }
});
