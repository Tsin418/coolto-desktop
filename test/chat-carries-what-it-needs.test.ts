import assert from "node:assert/strict";
import test, { after } from "node:test";

import { textTokens } from "../src/desktop/main/context-compaction-tail.js";
import { removeHarnessUserData } from "./support/desktop-agent-runtime-harness.js";
import {
  answerError, answerText, answerToolCall, type MockAnswer, type RecordedRequest,
} from "./support/provider-mock-server.js";
import { withConversation } from "./support/real-conversation.js";

const SMALL_WINDOW = 32_000;

const toolsOf = ({ body }: RecordedRequest) =>
  (body.tools as Array<{ function: { name: string } }> | undefined ?? []).map((tool) => tool.function.name);
/** About ten tokens a line, and no line twice: repeating text stops an answer. */
const talk = (lines: number) => Array.from({ length: lines }, (_, line) => `第 ${line * 37} 点想法说明`).join("\n");
const sizeOf = ({ rawBody }: RecordedRequest) => textTokens(rawBody);

/** Refuses what a service with this window refuses: the request together with the room for the answer. */
const inWindow = (window: number, text: string): MockAnswer => (request, response) => {
  const needed = sizeOf(request) + Number(request.body.max_tokens ?? 0);
  return needed <= window ? answerText(text, sizeOf(request))(request, response) : answerError(400, {
    error: { message: `This model's maximum context length is ${window} tokens. You requested ${needed} tokens.` },
  })(request, response);
};

after(removeHarnessUserData);

test("a model with 32k of context holds an ordinary conversation", () =>
  withConversation(async ({ say, save, context, mocks: [mock] }) => {
    await save({ baseUrl: mock.baseUrl, modelId: "small", apiKey: "key", contextWindow: SMALL_WINDOW });
    mock.answer(inWindow(SMALL_WINDOW, talk(120)));
    for (let turn = 0; turn < 30; turn += 1) await say(`${turn}：${talk(30)}`);
    const first = mock.requests[0]!;
    assert.ok(sizeOf(first) < 8_000, `${sizeOf(first)} tokens`);
    assert.ok(mock.requests.some(({ body }) => !body.tools), "the conversation outgrew the window and was summed up");
    const last = context().agent.getMessages().at(-1) as { role: string; stopReason?: string };
    assert.deepEqual([last.role, last.stopReason], ["assistant", "stop"]);
  }));

test("a model with 32k of context can save a posting and match it", () =>
  withConversation(async ({ say, save, mocks: [mock] }) => {
    await save({ baseUrl: mock.baseUrl, modelId: "small", apiKey: "key", contextWindow: SMALL_WINDOW });
    mock.answer(inWindow(SMALL_WINDOW, "好的。"));
    await say(`产品经理\n岗位职责：\n${"1. 负责产品规划和落地\n".repeat(60)}任职要求：\n1. 三年以上产品经验`);
    await say("匹配一下我的经历");
    assert.equal(mock.requests.length, 2);
    assert.ok(toolsOf(mock.requests[0]!).includes("prepare_jd_import"));
    assert.ok(toolsOf(mock.requests[1]!).includes("prepare_match_analysis"));
  }));

test("tools the model asks for are in its very next request", () =>
  withConversation(async ({ say, save, context, mocks: [mock] }) => {
    await save({ baseUrl: mock.baseUrl, modelId: "model", apiKey: "key" });
    mock.answer(answerToolCall("load_tools", { groups: ["materials"] }), answerText("好的"));
    await say("那件事你来处理吧");
    const [before, after] = mock.requests;
    assert.ok(toolsOf(before!).includes("load_tools"));
    assert.ok(!toolsOf(before!).includes("prepare_experience_maintenance"));
    assert.ok(toolsOf(after!).includes("prepare_experience_maintenance"));
    assert.match(after!.rawBody, /资料导入：/u);
    const result = context().agent.getMessages().find(({ role }) => role === "toolResult") as { isError?: boolean };
    assert.equal(result.isError, false, JSON.stringify(result));
  }));

test("the start of the request stays the same while the talk stays on one subject", () =>
  withConversation(async ({ say, save, mocks: [mock] }) => {
    await save({ baseUrl: mock.baseUrl, modelId: "model", apiKey: "key" });
    await say("https://jobs.example/1 帮我保存这个岗位");
    await say("谢谢");
    await say("好的");
    const [first, ...later] = mock.requests.map(({ body }) => JSON.stringify([body.messages[0], body.tools]));
    for (const next of later) assert.equal(next, first);
  }));
