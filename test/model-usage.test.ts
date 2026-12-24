import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

import { onModelUsage, type ModelUsage } from "../src/agent/model-usage.js";
import { createOpenAiCompatibleDependencies } from "../src/agent/openai-compatible-runtime.js";
import { testProviderConnection } from "../src/agent/provider-connection-test.js";
import { answerError, answerText, clearProviderEnv, startProviderMock, type MockAnswer } from "./support/provider-mock-server.js";

register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: "data:text/javascript,export const app = {};", shortCircuit: true };
  return next(specifier, context);
}`)}`);
const { estimate } = await import("../src/desktop/renderer/src/settings/usage-numbers.js");
const { AiUsageStore, clearStoredAiUsage } = await import("../src/desktop/main/ai-usage/usage-store.js");

clearProviderEnv();
const mock = await startProviderMock();
const folder = await mkdtemp(join(tmpdir(), "coolto-usage-"));
after(async () => { onModelUsage(undefined); await mock.close(); await rm(folder, { recursive: true, force: true }); });

const silent: MockAnswer = (_request, response) => {
  response.writeHead(200, { "content-type": "text/event-stream" });
  response.end(`data: ${JSON.stringify({ id: "1", object: "chat.completion.chunk", created: 1, model: "m",
    choices: [{ index: 0, delta: { content: "ok" }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`);
};

test("every request is counted: chat, summaries and the connection test, without any content", async () => {
  const counted: ModelUsage[] = [];
  onModelUsage((usage) => counted.push(usage));
  const { model, models, streamFn } = createOpenAiCompatibleDependencies("m", mock.baseUrl, () => "key-12345678");
  const context = { messages: [{ role: "user" as const, content: "secret words", timestamp: 1 }] };
  mock.answer(answerText("fine", 40));
  await (await streamFn(model, context, {})).result();
  await models!.completeSimple(model, context);
  await testProviderConnection({ baseUrl: mock.baseUrl, modelId: "m", apiKey: "key-12345678" });
  mock.answer(silent);
  await (await streamFn(model, context, {})).result();
  mock.answer(answerError(401, { error: { message: "Incorrect API key provided" } }));
  await (await streamFn(model, context, {})).result();
  await new Promise((done) => setImmediate(done));

  assert.deepEqual(counted.map((item) => [item.outcome, item.input, item.output]),
    [["counted", 40, 2], ["counted", 40, 2], ["counted", 40, 2], ["unreported", 0, 0], ["failed", 0, 0]]);
  assert.equal(counted[0]!.server, new URL(mock.baseUrl).host);
  assert.doesNotMatch(JSON.stringify(counted), /secret|fine|key-1234/u);
});

const usage = (at: Date, more: Partial<ModelUsage> = {}): ModelUsage =>
  ({ at: at.getTime(), server: "api.example.com", model: "m", input: 100, output: 10, cacheRead: 25, outcome: "counted", ...more });

test("counts survive a restart, and days and months are those of the computer's own clock", async () => {
  const zone = process.env.TZ;
  const directory = join(folder, "zones");
  try {
    process.env.TZ = "UTC";
    const store = new AiUsageStore(() => directory);
    // 2026-12-31 18:20 and 18:40 UTC are on either side of midnight in India (+5:30).
    await store.record(usage(new Date("2026-12-31T18:20:00Z")));
    await store.record(usage(new Date("2026-12-31T18:40:00Z"), { outcome: "unreported", input: 0, output: 0, cacheRead: 0 }));
    await store.record(usage(new Date("2026-12-25T12:00:00Z"), { model: "older" }));
    const now = new Date("2026-12-31T20:00:00Z");

    const london = await new AiUsageStore(() => directory).view(now);
    assert.deepEqual(london.today.map((row) => [row.model, row.requests, row.input, row.unreported]), [["m", 2, 100, 1]]);
    assert.deepEqual(london.week.map((row) => row.model), ["m", "older"]);
    assert.deepEqual(london.month.map((row) => row.model), ["m", "older"]);

    process.env.TZ = "Asia/Kolkata";
    const india = await new AiUsageStore(() => directory).view(now);
    assert.deepEqual(india.today.map((row) => [row.requests, row.input]), [[1, 0]]);
    assert.deepEqual(india.month.map((row) => row.requests), [1], "December is over there");
  } finally {
    if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone;
  }
});

test("prices are the user's own, a damaged file starts again, and clearing leaves nothing", async () => {
  const directory = join(folder, "prices");
  await mkdir(join(directory, "ai-usage"), { recursive: true });
  await writeFile(join(directory, "ai-usage", "usage.json"), "{half a fi");
  const store = new AiUsageStore(() => directory);
  assert.deepEqual((await store.view()).today, []);
  await store.record(usage(new Date()));
  const named = { server: "api.example.com", model: "m" };
  assert.deepEqual((await store.setPrice({ ...named, inputPrice: 2, outputPrice: 8 })).prices, [{ ...named, inputPrice: 2, outputPrice: 8 }]);
  assert.deepEqual((await store.setPrice(named)).prices, []);
  assert.match(await readFile(join(directory, "ai-usage", "usage.json"), "utf8"), /"requests":1/u);

  await clearStoredAiUsage(directory);
  assert.deepEqual((await store.view()).today, []);
  await assert.rejects(readFile(join(directory, "ai-usage", "usage.json")));
});

test("a price given for one side only does not make the other side free", () => {
  const row = { server: "s", model: "m", input: 1_000_000, output: 500_000, cacheRead: 0 } as Parameters<typeof estimate>[0];
  assert.equal(estimate(row, { server: "s", model: "m", inputPrice: 2 }), undefined);
  assert.equal(estimate(row, { server: "s", model: "m", inputPrice: 2, outputPrice: 8 }), 6);
  assert.equal(estimate({ ...row, output: 0 }, { server: "s", model: "m", inputPrice: 2 }), 2);
});
