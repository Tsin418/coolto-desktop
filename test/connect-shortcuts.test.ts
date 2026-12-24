import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";

import { findLocalModelServers, LOCAL_MODEL_SERVERS } from "../src/agent/local-model-servers.js";
import { parsePastedConfig } from "../src/desktop/renderer/src/settings/pasted-config.js";

test("local servers are asked for their models with one GET and no key", async () => {
  const seen: Array<[string | undefined, string | undefined, string | undefined]> = [];
  const serve = async (body: string) => {
    const server = createServer((request, response) => {
      seen.push([request.method, request.url, request.headers.authorization]);
      response.writeHead(200, { "content-type": "application/json" }).end(body);
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    return { server, port: (server.address() as AddressInfo).port };
  };
  const models = await serve(JSON.stringify({ data: [{ id: "qwen3:8b" }, { id: "nomic-embed-text" }] }));
  const other = await serve("<html>some other program</html>");
  const found = await findLocalModelServers([["Ollama", models.port], ["Page", other.port], ["Nothing", 1]]);
  models.server.close();
  other.server.close();
  assert.deepEqual(found, [{ name: "Ollama", baseUrl: `http://127.0.0.1:${models.port}/v1`, models: ["qwen3:8b"] }]);
  assert.deepEqual(seen.filter(([, url]) => url === "/v1/models"), seen, "only the list of models is read");
  assert.ok(seen.every(([method, , key]) => method === "GET" && key === undefined));
  assert.deepEqual(LOCAL_MODEL_SERVERS.slice(0, 2), [["Ollama", 11434], ["LM Studio", 1234]]);
});

test("a pasted block of settings is taken apart into its fields", () => {
  const all = { baseUrl: "https://relay.example/v1", apiKey: "sk-abc123", modelId: "m-1" };
  for (const text of [
    '{"base_url":"https://relay.example/v1","api_key":"sk-abc123","model":"m-1"}',
    '{ "env": { "OPENAI_BASE_URL": "https://relay.example/v1", "OPENAI_API_KEY": "sk-abc123", "OPENAI_MODEL": "m-1" } }',
    "OPENAI_BASE_URL=https://relay.example/v1\nOPENAI_API_KEY=sk-abc123\nOPENAI_MODEL=m-1",
    'client = OpenAI(api_key="sk-abc123", base_url="https://relay.example/v1")\nchat(model="m-1")',
  ]) assert.deepEqual(parsePastedConfig(text), all, text);
  assert.deepEqual(parsePastedConfig(`curl https://relay.example/v1/chat/completions \\\n -H "Authorization: Bearer sk-abc123" -d '{"model": "m-1"}'`),
    { ...all, baseUrl: "https://relay.example/v1/chat/completions" });
  assert.deepEqual(parsePastedConfig('$env:ANTHROPIC_BASE_URL="https://relay.example"; $env:ANTHROPIC_AUTH_TOKEN="sk-abc123"'),
    { baseUrl: "https://relay.example", apiKey: "sk-abc123" });
});

test("a single value and a stand-in are not taken for settings", () => {
  for (const text of ["sk-abc123", "https://api.deepseek.com", "API Key: sk-abc123", "apiKey=sk-abc123"]) {
    assert.equal(parsePastedConfig(text), undefined, text);
  }
  assert.deepEqual(parsePastedConfig('curl https://relay.example/v1 -H "Authorization: Bearer $OPENAI_API_KEY"'),
    { baseUrl: "https://relay.example/v1" });
  assert.equal(parsePastedConfig('{"base_url":"<your-url>","api_key":"sk-xxxxxxxx"}'), undefined);
});
