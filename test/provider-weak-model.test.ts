import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";

import { turnGovernorError } from "../src/agent/agent-errors.js";
import { answerText, clearProviderEnv, startProviderMock, type MockAnswer } from "./support/provider-mock-server.js";
import { LOOKUP, replayChat } from "./support/provider-replay-chat.js";
import { chunk, DONE, stream } from "./support/provider-replays.js";

// A weak model costs money for every round, so each of its habits has to end in a sentence.
const mock = await startProviderMock();
after(() => mock.close());
beforeEach(() => { clearProviderEnv(); mock.requests.length = 0; });

let serial = 0;
const call = (name: string, args: string): MockAnswer => (request, response) => stream([chunk({ role: "assistant",
  tool_calls: [{ index: 0, id: `weak-${serial += 1}`, type: "function", function: { name, arguments: args } }] }),
chunk({}, "tool_calls"), DONE])(request, response);
/** The models' answers in turn, many more of them than any run may ask for. */
const forever = (...habit: MockAnswer[]) => Array.from({ length: 80 }, (_, index) => habit[index % habit.length]!);

const HABITS: Array<[string, MockAnswer[], number]> = [
  ["leaves a required field out", [call(LOOKUP, "{}")], 3],
  ["writes arguments that are not JSON", [call(LOOKUP, "query=abc")], 3],
  ["asks for a tool that does not exist", [call("search_the_web", "{}")], 3],
  ["repeats one call", [call(LOOKUP, '{"query":"a"}')], 4],
  ["goes back and forth between two calls", [call(LOOKUP, '{"query":"a"}'), call(LOOKUP, '{"query":"b"}')], 12],
  ["goes round three calls", ["a", "b", "c"].map((query) => call(LOOKUP, `{"query":"${query}"}`)), 15],
];
for (const [habit, answers, most] of HABITS) {
  test(`a model that ${habit} is stopped with a sentence`, async () => {
    const chat = replayChat(mock, { still: true });
    const { error } = await chat.ask("帮我查一下", ...forever(...answers));
    assert.notEqual(error, "");
    assert.ok(mock.requests.length <= most, `${mock.requests.length} requests`);
  });
}

test("going back to the same place between steps that get somewhere is not going in circles", async () => {
  const chat = replayChat(mock, { still: true });
  const back = call(LOOKUP, '{"query":"back"}');
  const steps = Array.from({ length: 10 }, (_, index) => [call(LOOKUP, `{"query":"job ${index}"}`), back]).flat();
  const { error, answer } = await chat.ask("看十个岗位", ...steps, answerText("看完了。"));
  assert.deepEqual([error, answer, chat.executed.length], ["", "看完了。", 20]);
});

test("the sentence says what to do when it happens again", () => {
  assert.match(turnGovernorError("same_tool_outcome"), /换一个模型/u);
  assert.match(turnGovernorError("repeated_tool_errors"), /换一个模型/u);
});

test("a call written as text is asked for once more and then explained", async () => {
  const chat = replayChat(mock);
  const written = answerText(`<tool_call>{"name":"${LOOKUP}","arguments":{"query":"a"}}</tool_call>`);
  const { error, live } = await chat.ask("帮我查一下", written);
  assert.match(error, /写成了文字/u);
  assert.doesNotMatch(live, /tool_call/u);
  assert.equal(mock.requests.length, 2);
  assert.equal(chat.executed.length, 0);
});
