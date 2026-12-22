import assert from "node:assert/strict";
import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";

import { fauxProvider } from "@earendil-works/pi-ai/providers/faux";

import { createCooltoAgent } from "../src/agent/create-agent.js";
import { createOpenAiCompatibleDependencies } from "../src/agent/openai-compatible-runtime.js";
import { maybeCompactAgentContext } from "../src/desktop/main/context-compaction.js";
import { smallWindow } from "./support/small-window-model.js";

// The compaction summary is a separate completeSimple request. It must carry the
// key configured for the user's OpenAI-compatible endpoint, and it must never
// fall back to a DEEPSEEK_API_KEY from the environment for that custom base URL.
async function withSummaryServer(run: (baseUrl: string, seen: IncomingHttpHeaders[]) => Promise<void>) {
  const seen: IncomingHttpHeaders[] = [];
  const server = createServer((request, response) => {
    seen.push(request.headers);
    request.resume();
    request.on("end", () => {
      response.writeHead(200, { "content-type": "text/event-stream" });
      const chunk = { id: "1", object: "chat.completion.chunk", created: 1, model: "m",
        choices: [{ index: 0, delta: { role: "assistant", content: "SUMMARY" }, finish_reason: null }] };
      const done = { ...chunk, choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } };
      response.end(`data: ${JSON.stringify(chunk)}\n\ndata: ${JSON.stringify(done)}\n\ndata: [DONE]\n\n`);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen);
  } finally {
    server.close();
  }
}

function longConversationAgent() {
  const faux = fauxProvider({ tokensPerSecond: 0 });
  const agent = createCooltoAgent({ tools: [] }, {
    model: faux.getModel(), streamFn: faux.provider.streamSimple.bind(faux.provider),
  });
  agent.replaceMessages([{ role: "user", content: [{ type: "text", text: "x".repeat(80_000) }], timestamp: 1 }]);
  return agent;
}

test("the compaction summary request carries the configured API key, not the env key", async () => {
  process.env.DEEPSEEK_API_KEY = "sk-from-env";
  try {
    await withSummaryServer(async (baseUrl, seen) => {
      const deps = createOpenAiCompatibleDependencies("deepseek-v4-flash", baseUrl, () => "sk-user-configured");
      const agent = longConversationAgent();
      const compacted = await maybeCompactAgentContext(agent, {
        ...(deps.models ? { models: deps.models } : {}), model: smallWindow(deps.model, agent),
      });
      assert.equal(compacted, true);
      assert.deepEqual(seen.map((headers) => headers.authorization), ["Bearer sk-user-configured"]);
      assert.equal(agent.getMessages()[0]?.role, "compactionSummary");
    });
  } finally {
    delete process.env.DEEPSEEK_API_KEY;
  }
});

test("without a configured key no request sends the env key to a custom base URL", async () => {
  process.env.DEEPSEEK_API_KEY = "sk-from-env";
  try {
    await withSummaryServer(async (baseUrl, seen) => {
      const deps = createOpenAiCompatibleDependencies("deepseek-v4-flash", baseUrl, () => "");
      const agent = longConversationAgent();
      const compacted = await maybeCompactAgentContext(agent, {
        ...(deps.models ? { models: deps.models } : {}), model: smallWindow(deps.model, agent),
      });
      const stream = await deps.streamFn(deps.model, {
        messages: [{ role: "user", content: [{ type: "text", text: "hi" }], timestamp: 1 }],
      }, {});
      const message = await stream.result();
      // This address is on this computer, where a server needs no key: both requests go out
      // without one. A remote address without a key is refused (provider-request-shape.test.ts).
      assert.equal(compacted, true);
      assert.equal(message.stopReason, "stop");
      assert.deepEqual(seen.map((headers) => headers.authorization), [undefined, undefined]);
    });
  } finally {
    delete process.env.DEEPSEEK_API_KEY;
  }
});
