import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";

import { forgetLearnedParameters } from "../src/agent/provider-parameter-retry.js";
import { PROVIDER_ERRORS } from "../src/agent/provider-error-message.js";
import { answerText, clearProviderEnv, startProviderMock, type MockAnswer } from "./support/provider-mock-server.js";
import { assertSoundHistory, LOOKUP, replayChat, SAVE } from "./support/provider-replay-chat.js";
import { ADDRESSES, chunk, DONE, event, replay, stream } from "./support/provider-replays.js";

// Shapes that relays, local servers and older versions put into the stream. An answer has to
// arrive whole, and a call has to run once with the arguments the model wrote, or not at all.
const mock = await startProviderMock();
after(() => mock.close());
beforeEach(() => { clearProviderEnv(); mock.requests.length = 0; forgetLearnedParameters(); });

const done = answerText("好了");
const call = (fields: object, fn: object) => chunk({ tool_calls: [{ type: "function", ...fields, function: fn }] });
const END = chunk({}, "tool_calls");
const A = { query: "a" };
const B = { query: "b" };
const text = (args: object) => JSON.stringify(args);

const CALLS: Array<[string, string[], unknown[]]> = [
  ["arguments as an object", [call({ index: 0, id: "c1" }, { name: LOOKUP, arguments: A }), END, DONE], [A]],
  ["no id at all", [call({ index: 0 }, { name: LOOKUP, arguments: text(A) }), call({ index: 1 }, { name: LOOKUP, arguments: text(B) }), END, DONE], [A, B]],
  ["no index, arguments in pieces", [call({ id: "c1" }, { name: LOOKUP, arguments: "" }),
    ...['{"que', 'ry":"', 'a"}'].map((part) => call({}, { arguments: part })), END, DONE], [A]],
  ["index null, two calls", [call({ index: null, id: "c1" }, { name: LOOKUP, arguments: text(A) }),
    call({ index: null, id: "c2" }, { name: LOOKUP, arguments: text(B) }), END, DONE], [A, B]],
  ["every call has index 0", [call({ index: 0, id: "c1" }, { name: LOOKUP, arguments: text(A) }),
    call({ index: 0, id: "c2" }, { name: LOOKUP, arguments: text(B) }), END, DONE], [A, B]],
  ["two calls share one id", [call({ index: 0, id: "same" }, { name: LOOKUP, arguments: text(A) }),
    call({ index: 1, id: "same" }, { name: LOOKUP, arguments: text(B) }), END, DONE], [A, B]],
  ["the last chunk repeats the whole call", [call({ index: 0, id: "c1" }, { name: LOOKUP, arguments: '{"query":' }),
    call({ index: 0 }, { arguments: '"a"}' }), call({ index: 0, id: "c1" }, { name: LOOKUP, arguments: text(A) }), END, DONE], [A]],
  ["arguments null for a call without any", [call({ index: 0, id: "c1" }, { name: SAVE, arguments: null }), END, DONE], [{}]],
  ["arguments \"null\"", [call({ index: 0, id: "c1" }, { name: SAVE, arguments: "null" }), END, DONE], [{}]],
  ["finish_reason stop after a call", [call({ index: 0, id: "c1" }, { name: LOOKUP, arguments: text(A) }), chunk({}, "stop"), DONE], [A]],
  ["finish_reason tool_use", [call({ index: 0, id: "c1" }, { name: LOOKUP, arguments: text(A) }), chunk({}, "tool_use"), DONE], [A]],
  ["no finish_reason, only [DONE]", [call({ index: 0, id: "c1" }, { name: LOOKUP, arguments: text(A) }), DONE], [A]],
];
for (const [name, events, expected] of CALLS) {
  test(`tool call: ${name}`, async () => {
    const chat = replayChat(mock);
    const { error, answer } = await chat.ask("查一下", stream(events), done);
    assert.deepEqual([error, answer, chat.executed.map(({ args }) => args)], ["", "好了", expected]);
    assertSoundHistory(mock);
  });
}

const HELLO = "你好，世界🌏";
const hello = [...HELLO].map((content) => chunk({ content }));
const whole = (message: object, reason = "stop"): MockAnswer => (_request, response) => {
  response.writeHead(200, { "content-type": "application/json" });
  response.end(JSON.stringify({ id: "x", object: "chat.completion", choices: [{ index: 0, message, finish_reason: reason }] }));
};
const ANSWERS: Array<[string, MockAnswer]> = [
  ["no [DONE]", stream([...hello, chunk({}, "stop")])],
  ["[DONE] without a finish_reason", stream([...hello, DONE])],
  ["an empty finish_reason in every chunk", stream([...[...HELLO].map((content) => chunk({ content }, "")), chunk({}, "stop"), DONE])],
  ["finish_reason end_turn", stream([...hello, chunk({}, "end_turn"), DONE])],
  ["finish_reason STOP", stream([...hello, chunk({}, "STOP"), DONE])],
  ["an event without data as keep-alive", stream(["event: ping\n\n", ...hello, "data:\n\n", chunk({}, "stop"), DONE])],
  ["the last event is not closed by an empty line", stream([...hello, chunk({}, "stop").trimEnd()])],
  ["the connection drops after the last chunk", stream([...hello, chunk({}, "stop")], { cut: true })],
  ["choices null and usage null", stream([event({ choices: null, usage: null }), ...hello, chunk({}, "stop"), event({ usage: null }), DONE])],
  ["the text as a list of parts", stream([chunk({ content: [{ type: "text", text: HELLO }] }), chunk({}, "stop"), DONE])],
  ["the whole answer as JSON although a stream was asked for", whole({ role: "assistant", content: HELLO })],
  ["reasoning in tags, cut anywhere", stream([..."\n<think>先想 a<b 再答</think>\n\n"].map((content) => chunk({ content })).concat(hello, chunk({}, "stop"), DONE))],
  ["an empty reasoning block", stream([chunk({ content: "<think></think>\n" }), ...hello, chunk({}, "stop"), DONE])],
];
for (const [name, answer] of ANSWERS) {
  test(`answer: ${name}`, async () => {
    const chat = replayChat(mock);
    assert.deepEqual(await chat.ask("你好", answer), { live: HELLO, answer: HELLO, error: "" });
    assert.equal(mock.requests.length, 1, "nothing had to be asked twice");
    assert.equal((await chat.ask("继续", done)).answer, "好了");
  });
}

test("reasoning whose opening tag was part of the prompt leaves the answer, and later answers from the start", async () => {
  const chat = replayChat(mock);
  const orphan = stream([chunk({ content: "用户在打招呼。\n" }), chunk({ content: "</think>\n\n" }), ...hello, chunk({}, "stop"), DONE]);
  assert.equal((await chat.ask("你好", orphan)).answer, HELLO);
  assert.deepEqual(await chat.ask("你好", orphan), { live: HELLO, answer: HELLO, error: "" });
  // Learned or not, a reply without any tag is the answer.
  assert.deepEqual(await chat.ask("你好", stream([...hello, chunk({}, "stop"), DONE])), { live: HELLO, answer: HELLO, error: "" });
});

test("an answer about the tags keeps them", async () => {
  const about = "模型把推理写在 `<think>` 和 `</think>` 之间。\n\n```\n<tool_call>{\"name\":\"x\"}</tool_call>\n```";
  const chat = replayChat(mock);
  assert.deepEqual(await chat.ask("这是什么标签", stream([...parts(about), chunk({}, "stop"), DONE])), { live: about, answer: about, error: "" });
});
const parts = (value: string) => (value.match(/[\s\S]{1,3}/gu) ?? []).map((content) => chunk({ content }));

test("a call cut off by the length limit is not run", async () => {
  const chat = replayChat(mock);
  const { answer } = await chat.ask("查一下", stream([call({ index: 0, id: "c1" }, { name: SAVE, arguments: '{"text":"half' }),
    chunk({}, "length"), DONE]), done);
  assert.deepEqual([chat.executed, answer], [[], "好了"]);
});

test("a call that is still being written when the connection drops runs once, after the retry", async () => {
  const chat = replayChat(mock);
  const cut = stream([call({ index: 0, id: "c1" }, { name: SAVE, arguments: '{"text":"ha' })], { cut: true });
  const { error, answer } = await chat.ask("记一下", cut, replay("openai", { calls: [{ name: SAVE, args: { text: "half" } }] }), done);
  assert.deepEqual([error, answer, chat.executed.map(({ args }) => args)], ["", "好了", [{ text: "half" }]]);
});

const WRITTEN_CALLS: Array<[string, string]> = [
  ["Qwen and Hermes", `<tool_call>\n{"name": "${SAVE}", "arguments": {"text": "x"}}\n</tool_call>`],
  ["GLM", `<tool_call>${SAVE}\n<arg_key>text</arg_key>\n<arg_value>x</arg_value>\n</tool_call>`],
  ["DeepSeek", `<｜tool▁calls▁begin｜><｜tool▁call▁begin｜>function<｜tool▁sep｜>${SAVE}\n{"text":"x"}<｜tool▁call▁end｜><｜tool▁calls▁end｜>`],
  ["Kimi", `<|tool_calls_section_begin|><|tool_call_begin|>functions.${SAVE}:0<|tool_call_argument_begin|>{"text":"x"}<|tool_call_end|>`],
  ["MiniMax", `<minimax:tool_call>\n<invoke name="${SAVE}">\n<parameter name="text">x</parameter>\n</invoke>\n</minimax:tool_call>`],
  ["Llama", `<function=${SAVE}>{"text": "x"}</function>`],
  ["Mistral", `[TOOL_CALLS][{"name": "${SAVE}", "arguments": {"text": "x"}}]`],
  ["bare JSON", `{"name": "${SAVE}", "parameters": {"text": "x"}}`],
  ["fenced JSON", `\`\`\`json\n{"name": "${SAVE}", "arguments": {"text": "x"}}\n\`\`\``],
];
for (const [name, written] of WRITTEN_CALLS) {
  test(`a call written as text is not shown, not run and explained (${name})`, async () => {
    const chat = replayChat(mock);
    const { live, error } = await chat.ask("记一下", stream([...parts(`我来记录。\n${written}`), chunk({}, "stop"), DONE]));
    assert.deepEqual([live.replaceAll(/我来记录。\n?/gu, ""), chat.executed], ["", []]);
    assert.ok(error.startsWith(PROVIDER_ERRORS.toolCallAsText), error);
    assert.equal((await chat.ask("换个问题", done)).answer, "好了");
  });
}

test("Gemini gets the signature of a call back with it", async () => {
  const chat = replayChat(mock, { address: ADDRESSES.gemini, model: "gemini-9-pro" });
  await chat.ask("查一下", replay("gemini", { calls: [{ name: LOOKUP, args: A }, { name: LOOKUP, args: B }] }), done);
  const sent = mock.requests[1]!.body.messages.find(({ role }) => role === "assistant") as unknown as {
    tool_calls: Array<{ extra_content?: unknown }>; reasoning_details?: unknown };
  assert.deepEqual(sent.tool_calls.map((item) => item.extra_content),
    [{ google: { thought_signature: "CvcBAdHtim9TaWduYXR1cmU=" } }, undefined]);
  assert.equal(sent.reasoning_details, undefined);
});
