import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";

import { CONNECTION_TEXTS, testProviderConnection } from "../src/agent/provider-connection-test.js";
import { createOpenAiCompatibleDependencies } from "../src/agent/openai-compatible-runtime.js";
import { forgetLearnedParameters } from "../src/agent/provider-parameter-retry.js";
import { clearProviderEnv, startProviderMock } from "./support/provider-mock-server.js";
import { assertSoundHistory, LOOKUP, replayChat, SAVE } from "./support/provider-replay-chat.js";
import { ADDRESSES, replay, type ServiceName, type Turn, type Wire } from "./support/provider-replays.js";

// Nobody can run this app against every service with a real key. These are replays written from
// public documentation: each service's own way to stream reasoning, text and tool calls.
const mock = await startProviderMock();
after(() => mock.close());
beforeEach(() => { clearProviderEnv(); mock.requests.length = 0; forgetLearnedParameters(); });

const REASONING = "用户想比较两段经历。先查资料，再回答。";
const ANSWER = "你更适合第二个岗位🚀：\n\n- 订单系统经验吻合\n- 需要补充 `Kafka` 细节";
const first: Turn = { reasoning: REASONING, text: "我先查一下。",
  calls: [{ name: LOOKUP, args: { query: "经历 A" } }, { name: LOOKUP, args: { query: "后端🚀 \"资深\"" } }] };
const second: Turn = { reasoning: REASONING, calls: [{ name: SAVE, args: { text: "第二个岗位" } }] };
const last: Turn = { reasoning: REASONING, text: ANSWER };
/** Bytes cut inside characters and Windows line ends, as proxies deliver them. */
const WIRES: Array<[string, Wire]> = [["as documented", {}], ["cut into 7 bytes, CRLF", { bytes: 7, crlf: true }]];

for (const service of Object.keys(ADDRESSES) as ServiceName[]) {
  for (const [name, wire] of WIRES) {
    test(`${service}: a chat with tools arrives complete and clean (${name})`, async () => {
      const chat = replayChat(mock, { address: ADDRESSES[service] });
      const one = await chat.ask("比较一下", replay(service, first, wire), replay(service, second, wire), replay(service, last, wire));
      assert.equal(one.error, "");
      assert.deepEqual(chat.executed.map(({ args }) => args),
        [{ query: "经历 A" }, { query: "后端🚀 \"资深\"" }, { text: "第二个岗位" }]);
      assert.equal(one.answer, ANSWER);
      assert.equal(one.live, `我先查一下。${ANSWER}`);
      const two = await chat.ask("再查一次", replay(service, first, wire), replay(service, last, wire));
      assert.deepEqual([two.error, two.answer, chat.executed.length], ["", ANSWER, 5]);
      assertSoundHistory(mock);
    });
  }

  test(`${service}: the connection test and a summary work`, async () => {
    const config = { baseUrl: ADDRESSES[service], apiKey: "test-key", modelId: "some-model" };
    mock.answer(replay(service, { reasoning: REASONING, calls: [{ name: "confirm_connection", args: { ready: true } }] }));
    assert.deepEqual(await mock.at(config.baseUrl, () => testProviderConnection(config)),
      { status: "ok", message: CONNECTION_TEXTS.ok });
    mock.answer(replay(service, last));
    const { model, models } = createOpenAiCompatibleDependencies("some-model", config.baseUrl, () => "test-key");
    const summary = await mock.at(config.baseUrl, () => models!.completeSimple(model,
      { messages: [{ role: "user", content: "总结", timestamp: 1 }] }));
    assert.equal(summary.stopReason, "stop");
    assert.equal(summary.content.flatMap((part) => part.type === "text" ? [part.text] : []).join(""), ANSWER);
  });
}
