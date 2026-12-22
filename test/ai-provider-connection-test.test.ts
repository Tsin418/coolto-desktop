import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, beforeEach } from "node:test";

import { CONNECTION_TEXTS, testProviderConnection } from "../src/agent/provider-connection-test.js";
import { PROVIDER_ERRORS } from "../src/agent/provider-error-message.js";
import { setLocale, translate } from "../src/desktop/renderer/src/i18n/locale.js";
import { answerError, answerText, answerToolCall, clearProviderEnv, startProviderMock } from "./support/provider-mock-server.js";

// "测试连接" in the AI settings: one request with the values in the form, saved or not.
(globalThis as Record<string, unknown>).__cooltoConnectionStub = {
  app: { getPath: () => tmpdir() },
  safeStorage: { isEncryptionAvailable: () => true, encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8") },
};
const stubUrl = `data:text/javascript,${encodeURIComponent(
  "const stub = globalThis.__cooltoConnectionStub; export const app = stub.app; export const safeStorage = stub.safeStorage;")}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);
const { registerAiProviderIpc } = await import("../src/desktop/main/ai-provider-ipc.js");
const { ElectronAiProviderStore } = await import("../src/desktop/main/ai-provider-store.js");
const { resolveAiProviderConfig } = await import("../src/ai-provider-runtime.js");

const mock = await startProviderMock();
const other = await startProviderMock();
after(async () => { await mock.close(); await other.close(); });
beforeEach(() => { clearProviderEnv(); mock.requests.length = 0; other.requests.length = 0; });

const ready = answerToolCall("confirm_connection", { ready: true });
const config = (extra = {}) => ({ baseUrl: mock.baseUrl, apiKey: "key", modelId: "m", ...extra });

test("one small request with a tool tells whether the model can be used", async () => {
  mock.answer(ready);
  assert.deepEqual(await testProviderConnection(config()), { status: "ok", message: CONNECTION_TEXTS.ok });
  assert.equal(mock.requests.length, 1);
  assert.ok(mock.requests[0]!.rawBody.length < 1_500, "it costs next to nothing");
  assert.equal(mock.requests[0]!.headers.authorization, "Bearer key");
  mock.answer(answerText("I am ready."));
  assert.deepEqual(await testProviderConnection(config()), { status: "limited", message: CONNECTION_TEXTS.noToolCall });
});

test("each failure names its cause", async () => {
  const cases = [
    [answerError(401, { error: { message: "bad key" } }), "keyRejected"],
    [answerError(404, { error: { message: "The model `m` does not exist" } }), "modelNotFound"],
    [answerError(400, { error: { message: "m does not support tools" } }), "toolsUnsupported"],
    [answerError(404, "<html>nothing here</html>", "text/html"), "addressNotFound"],
  ] as const;
  for (const [answer, reason] of cases) {
    mock.answer(answer);
    const { status, message } = await testProviderConnection(config());
    assert.equal(status, "failed");
    assert.ok(message.startsWith(PROVIDER_ERRORS[reason]), `${reason}: ${message}`);
  }
  assert.deepEqual(await testProviderConnection(config({ baseUrl: "http://127.0.0.1:9/v1" })),
    { status: "failed", message: PROVIDER_ERRORS.localUnreachable });
  mock.answer((_request, response) => { response.destroy(); });
  assert.deepEqual(await testProviderConnection(config()), { status: "failed", message: PROVIDER_ERRORS.localUnreachable });
  assert.equal((await testProviderConnection({ baseUrl: "https://llm.example/v1", apiKey: "", modelId: "m" })).message,
    PROVIDER_ERRORS.notConfigured);
});

test("a service that never answers does not keep the button busy", async () => {
  mock.answer(() => undefined);
  assert.deepEqual(await testProviderConnection(config(), 200), { status: "failed", message: CONNECTION_TEXTS.timeout });
});

type Handler = (event: unknown, input: unknown) => Promise<{ status: string; message: string }>;
async function withSettings(run: (call: (name: string, input: unknown) => ReturnType<Handler>) => Promise<void>) {
  const userData = await mkdtemp(join(tmpdir(), "coolto-ai-test-"));
  const handlers = new Map<string, Handler>();
  registerAiProviderIpc({ handle: (channel: string, handler: Handler) => handlers.set(channel, handler) } as never,
    new ElectronAiProviderStore(userData));
  try {
    await run(async (name, input) => handlers.get(`ai-provider:${name}`)!({}, input));
  } finally { await rm(userData, { recursive: true, force: true, maxRetries: 5 }); }
}

test("the form can be tested before saving, and testing changes nothing", () => withSettings(async (call) => {
  mock.answer(ready);
  other.answer(ready);
  await call("save", { baseUrl: mock.baseUrl, modelId: "saved", apiKey: "sk-saved" });
  assert.equal((await call("test", { baseUrl: mock.baseUrl, modelId: "typed" })).status, "ok");
  assert.equal(mock.requests[0]!.headers.authorization, "Bearer sk-saved", "an empty key field means the saved key");
  assert.equal(mock.requests[0]!.body.model, "typed");
  assert.equal((await call("test", { baseUrl: other.baseUrl, modelId: "typed", apiKey: "sk-new" })).status, "ok");
  assert.equal(other.requests[0]!.headers.authorization, "Bearer sk-new");
  await assert.rejects(call("test", { baseUrl: "https://llm.example/v1", modelId: "typed" }), /另一台服务器/u);
  assert.equal((await call("test", { baseUrl: other.baseUrl, modelId: "typed" })).status, "ok");
  assert.equal(other.requests[1]!.headers.authorization, undefined, "the saved key never reaches another server");
  assert.deepEqual(resolveAiProviderConfig({}), { baseUrl: mock.baseUrl, modelId: "saved", apiKey: "sk-saved" });
}));

test("a context window is saved with the model, and an address of its own needs a model name", () => withSettings(async (call) => {
  await call("save", { baseUrl: mock.baseUrl, modelId: "m", apiKey: "k", contextWindow: 32_768 });
  assert.equal(resolveAiProviderConfig({}).contextWindow, 32_768);
  assert.equal((await call("get", undefined) as unknown as { contextWindow: number }).contextWindow, 32_768);
  await call("save", { baseUrl: mock.baseUrl, modelId: "m" });
  assert.equal("contextWindow" in resolveAiProviderConfig({}), false, "an emptied field goes back to the known value");
  await assert.rejects(call("save", { baseUrl: mock.baseUrl, modelId: "m", contextWindow: 128 }), /上下文长度/u);
  await assert.rejects(call("save", { baseUrl: mock.baseUrl, modelId: " " }), /请填写模型名/u);
}));

test("what the test says exists in English", () => {
  setLocale("en-US");
  try {
    for (const text of Object.values(CONNECTION_TEXTS)) assert.doesNotMatch(translate(text), /[一-鿿]/u, text);
  } finally { setLocale("zh-CN"); }
});
