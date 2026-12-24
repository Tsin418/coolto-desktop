import assert from "node:assert/strict";
import { createServer, type IncomingMessage } from "node:http";
import { createServer as createSocketServer, type AddressInfo, type Socket } from "node:net";
import test, { after, beforeEach } from "node:test";

import { PROVIDER_ERRORS } from "../src/agent/provider-error-message.js";
import { listProviderModels } from "../src/agent/provider-model-list.js";

const seen: IncomingMessage[] = [];
let answer: (path: string) => [status: number, body: string, headers?: Record<string, string>] = () => [200, "{}"];
const server = createServer((request, response) => {
  seen.push(request);
  const [status, body, headers] = answer(request.url ?? "");
  response.writeHead(status, { "content-type": "application/json", ...headers }).end(body);
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
after(() => { server.closeAllConnections(); server.close(); });
beforeEach(() => { seen.length = 0; });

const ask = (baseUrl = `${origin}/v1`, apiKey = "sk-mine") => listProviderModels({ baseUrl, apiKey, modelId: "" }, 3_000);
const list = (...ids: unknown[]) => JSON.stringify({ object: "list", data: ids.map((id) => typeof id === "string" ? { id } : id) });

test("the models of the service come back without the ones that cannot chat", async () => {
  answer = () => [200, list("qwen3.7-plus", "text-embedding-v4", "qwen-image-plus", "qwen3-asr-flash", "qwen-mt-plus", "models/gemini-3.5-flash",
    "qwen3.7-plus", "", { id: "no-tools", supported_parameters: ["temperature"] }, { id: "with-tools", supported_parameters: ["tools"] })];
  assert.deepEqual(await ask(), { status: "ok", baseUrl: `${origin}/v1`,
    models: ["qwen3.7-plus", "gemini-3.5-flash", "with-tools"] });
  assert.equal(seen[0]!.url, "/v1/models");
  assert.equal(seen[0]!.method, "GET");
  assert.equal(seen[0]!.headers.authorization, "Bearer sk-mine");
});

test("a server of the user's own is asked without any key header", async () => {
  answer = () => [200, list("qwen3:8b")];
  assert.equal((await ask(undefined, "")).status, "ok");
  assert.equal(seen[0]!.headers.authorization, undefined);
  assert.deepEqual(await ask("https://api.example.com/v1", ""), { status: "refused", message: PROVIDER_ERRORS.keyRequired });
});

test("a refused key is final, a missing list is not", async () => {
  answer = () => [401, JSON.stringify({ error: { message: "bad key sk-mine" } })];
  assert.deepEqual(await ask(), { status: "refused", message: PROVIDER_ERRORS.keyRejected });
  // Gemini answers a wrong key with 400.
  answer = () => [400, JSON.stringify([{ error: { code: 400, message: "Please pass a valid API key", status: "INVALID_ARGUMENT" } }])];
  assert.deepEqual(await ask(), { status: "refused", message: PROVIDER_ERRORS.keyRejected });
  for (const body of ["<html>not here</html>", "{}", JSON.stringify({ error: { message: "no such route" } })]) {
    answer = () => [body.startsWith("{\"error") ? 404 : 200, body];
    assert.equal((await ask()).status, "unavailable", body);
  }
  answer = () => [403, JSON.stringify({ error: { message: "missing scope" } })];
  assert.equal((await ask()).status, "unavailable");
});

test("an address without its version is tried once more with /v1, on the same server", async () => {
  answer = (path) => path === "/v1/models" ? [200, list("m")] : [404, "not found"];
  assert.deepEqual(await ask(origin), { status: "ok", baseUrl: `${origin}/v1`, models: ["m"] });
  assert.deepEqual(seen.map((request) => request.url), ["/models", "/v1/models"]);
});

test("a redirect is not followed with the key", async () => {
  answer = (path) => path === "/v1/models" ? [302, "", { location: `${origin}/elsewhere` }] : [200, list("m")];
  assert.equal((await ask()).status, "unavailable");
  assert.deepEqual(seen.map((request) => request.url), ["/v1/models"]);
});

test("a service that is not there is named as the cause", async () => {
  assert.deepEqual(await ask("http://127.0.0.1:9/v1"), { status: "refused", message: PROVIDER_ERRORS.localUnreachable });
});

test("Claude gets its key the way its own list expects it", async () => {
  const real = globalThis.fetch;
  const sent: Array<[string, Record<string, string>]> = [];
  globalThis.fetch = (async (url: string, init: { headers: Record<string, string> }) => {
    sent.push([String(url), init.headers]);
    return new Response(list("claude-haiku-5-5"), { status: 200 });
  }) as unknown as typeof fetch;
  try {
    assert.equal((await ask("https://api.anthropic.com/v1", "sk-ant-x")).status, "ok");
  } finally { globalThis.fetch = real; }
  assert.equal(sent[0]![0], "https://api.anthropic.com/v1/models?limit=1000");
  assert.equal(sent[0]![1]["x-api-key"], "sk-ant-x");
  assert.equal(sent[0]![1].authorization, undefined);
});

// Seen as "this service has no list, enter a model name", although the service was never reached.
test("a connection that breaks off is a service that cannot be reached", async () => {
  for (const end of [(socket: Socket) => socket.resetAndDestroy(), (socket: Socket) => socket.end(),
    (socket: Socket) => { socket.write("HTTP/1.1 200 OK\r\ncontent-length: 500\r\n\r\n{\"data\":["); setTimeout(() => socket.destroy(), 50); }]) {
    const broken = createSocketServer((socket) => { socket.on("error", () => undefined); socket.once("data", () => end(socket)); });
    await new Promise<void>((resolve) => broken.listen(0, "127.0.0.1", resolve));
    const answered = await ask(`http://127.0.0.1:${(broken.address() as AddressInfo).port}/v1`);
    broken.close();
    assert.deepEqual(answered, { status: "refused", message: PROVIDER_ERRORS.localUnreachable });
  }
});

test("a server without a single model says so with an empty list", async () => {
  for (const body of ['{"object":"list","data":null}', '{"object":"list","data":[]}']) {
    answer = () => [200, body];
    assert.deepEqual(await ask(), { status: "ok", baseUrl: `${origin}/v1`, models: [] }, body);
  }
});

test("a key no request can carry is refused as a key, not as a broken connection", async () => {
  assert.deepEqual(await ask(undefined, "我的sk-key"), { status: "refused", message: PROVIDER_ERRORS.keyRejected });
  assert.equal(seen.length, 0);
});

test("an answer that is far too large is not read to its end", async () => {
  let sent = 0;
  const endless = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    const more = (): void => { while (sent < 200 && !response.destroyed) { sent += 1; if (!response.write(Buffer.alloc(1_000_000, 32))) { response.once("drain", more); return; } } response.end(); };
    more();
  });
  await new Promise<void>((resolve) => endless.listen(0, "127.0.0.1", resolve));
  try {
    assert.equal((await ask(`http://127.0.0.1:${(endless.address() as AddressInfo).port}/v1`)).status, "unavailable");
    assert.ok(sent < 100, `${sent} MB were read`);
  } finally {
    endless.closeAllConnections();
    endless.close();
  }
});
