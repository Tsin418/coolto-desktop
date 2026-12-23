import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";

import { forgetLearnedParameters } from "../src/agent/provider-parameter-retry.js";
import { answerText, clearProviderEnv, startProviderMock } from "./support/provider-mock-server.js";
import { assertSoundHistory, LOOKUP, replayChat, SAVE } from "./support/provider-replay-chat.js";
import { chunk, DONE, replay, stream } from "./support/provider-replays.js";

// A relay (One API / New API style) that loses its upstream closes the stream with a bare
// `data: [DONE]`: no finish_reason, and the arguments of the call are only half there. Such a
// call is not run with what arrived. A whole call without a finish_reason still is: some
// services never send one.
const mock = await startProviderMock();
after(() => mock.close());
beforeEach(() => { clearProviderEnv(); mock.requests.length = 0; forgetLearnedParameters(); });

const done = answerText("好了");
const call = (fields: object, fn: object) => chunk({ tool_calls: [{ type: "function", ...fields, function: fn }] });
const begun = call({ index: 0, id: "c1" }, { name: SAVE, arguments: "" });
const piece = (text: string, index = 0) => call({ index }, { arguments: text });
const NOTE = { text: "第一段写完了，第二段也写完了" };

const CUT_OFF: Array<[string, string[]]> = [
  ["in the middle of a text", [begun, piece('{"text":"第一段写完了，第二段写到一')]],
  ["after an escape sign", [begun, piece('{"text":"第一段写完了\\')]],
  ["between two fields", [begun, piece('{"text":"第一段写完了",')]],
  ["before the closing brace", [begun, piece('{"text":"第一段写完了"')]],
  ["inside arguments written as a text of their own", [begun, piece('"{\\"text\\":\\"第一段写完了')]],
  ["in the second of two calls", [call({ index: 0, id: "c1" }, { name: LOOKUP, arguments: '{"query":"a"}' }),
    call({ index: 1, id: "c2" }, { name: SAVE, arguments: "" }), piece('{"text":"第一段写到一', 1)]],
];
for (const [name, events] of CUT_OFF) {
  test(`a call that broke off ${name} before a bare [DONE] is not run`, async () => {
    const chat = replayChat(mock);
    const { error, answer } = await chat.ask("记一下", stream([...events, DONE]), done);
    assert.deepEqual([error, answer, chat.executed], ["", "好了", []]);
    assertSoundHistory(mock);
  });
}

const WHOLE: Array<[string, string[]]> = [
  ["in pieces", [begun, ...JSON.stringify(NOTE).match(/[\s\S]{1,7}/gu)!.map((text) => piece(text))]],
  ["with a line break the model did not escape", [begun, piece('{"text":"第一段写完了，'), piece('\n第二段也写完了"}\n')]],
];
for (const [name, events] of WHOLE) {
  test(`a whole call ${name} runs after a bare [DONE] without a finish_reason`, async () => {
    const chat = replayChat(mock);
    const { error, answer } = await chat.ask("记一下", stream([...events, DONE]), done);
    assert.deepEqual([error, answer, chat.executed.map(({ args }) => (args as typeof NOTE).text.replace("\n", ""))],
      ["", "好了", [NOTE.text]]);
    assertSoundHistory(mock);
  });
}

test("a call that broke off when the service just closed the stream is asked for again and runs once", async () => {
  const chat = replayChat(mock);
  const closed = stream([begun, piece('{"text":"第一段写完了，第二段写到一')]);
  const { error, answer } = await chat.ask("记一下", closed, replay("openai", { calls: [{ name: SAVE, args: NOTE }] }), done);
  assert.deepEqual([error, answer, chat.executed.map(({ args }) => args)], ["", "好了", [NOTE]]);
});
