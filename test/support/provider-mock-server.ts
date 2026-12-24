// A loopback Chat Completions server that records every request, for tests of the
// user-configured model provider. `at(address)` sends requests meant for a public
// vendor address to it, so nothing leaves the machine.
import { createServer, type IncomingHttpHeaders, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface RecordedRequest {
  path: string;
  headers: IncomingHttpHeaders;
  body: Record<string, unknown> & { messages: Array<{ role: string }> };
  rawBody: string;
}
export type MockAnswer = (request: RecordedRequest, response: ServerResponse) => void | Promise<void>;

export const PROVIDER_ENV_NAMES = ["LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL", "LLM_MAX_TOKENS",
  "OPENAI_BASE_URL", "OPENAI_API_KEY", "DEEPSEEK_API_KEY", "COOLTO_MODEL", "PI_CACHE_RETENTION"];
export function clearProviderEnv(): void {
  for (const name of PROVIDER_ENV_NAMES) delete process.env[name];
}

const chunk = (delta: object, finishReason: string | null = null) => ({
  id: "chatcmpl-1", object: "chat.completion.chunk", created: 1, model: "served-model",
  choices: [{ index: 0, delta, finish_reason: finishReason }],
});
function sse(response: ServerResponse, chunks: object[]): void {
  response.writeHead(200, { "content-type": "text/event-stream" });
  response.end(`${chunks.map((item) => `data: ${JSON.stringify(item)}\n\n`).join("")}data: [DONE]\n\n`);
}

export const answerText = (text: string, promptTokens = 10): MockAnswer => (_request, response) => sse(response, [
  chunk({ role: "assistant", content: text }),
  { ...chunk({}, "stop"), usage: {
    prompt_tokens: promptTokens, completion_tokens: 2, total_tokens: promptTokens + 2 } },
]);

/** The call's arguments arrive split over several chunks, as real services send them. */
export const answerToolCall = (name: string, args: object): MockAnswer => (_request, response) => {
  const text = JSON.stringify(args);
  const half = Math.ceil(text.length / 2);
  const part = (value: string) => chunk({ tool_calls: [{ index: 0, function: { arguments: value } }] });
  sse(response, [
    chunk({ role: "assistant", content: null, tool_calls: [
      { index: 0, id: "call_1", type: "function", function: { name, arguments: "" } }] }),
    part(text.slice(0, half)), part(text.slice(half)), chunk({}, "tool_calls"),
  ]);
};

export const answerError = (status: number, body: object | string, contentType = "application/json"): MockAnswer =>
  (_request, response) => {
    response.writeHead(status, { "content-type": contentType });
    response.end(typeof body === "string" ? body : JSON.stringify(body));
  };

export interface ProviderMock {
  baseUrl: string;
  requests: RecordedRequest[];
  /** Answers in order; the last one repeats. */
  answer(...answers: MockAnswer[]): void;
  /** Runs `run` with every request of the public `address` redirected here. */
  at<T>(address: string, run: () => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export async function startProviderMock(): Promise<ProviderMock> {
  const requests: RecordedRequest[] = [];
  let answers: MockAnswer[] = [answerText("ok")];
  const server = createServer((request, response) => {
    const parts: Buffer[] = [];
    request.on("data", (data: Buffer) => parts.push(data));
    request.on("end", () => {
      const rawBody = Buffer.concat(parts).toString("utf8");
      const recorded = { path: request.url ?? "", headers: request.headers, rawBody,
        body: JSON.parse(rawBody) as RecordedRequest["body"] };
      requests.push(recorded);
      void (answers.length > 1 ? answers.shift()! : answers[0]!)(recorded, response);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    baseUrl: `${origin}/v1`,
    requests,
    answer: (...next) => { answers = next; },
    at: async (address, run) => {
      const realFetch = globalThis.fetch;
      const expected = new URL(address).origin;
      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        if (url.origin !== expected) throw new Error(`unexpected request to ${url.origin}`);
        return realFetch(`${origin}${url.pathname}${url.search}`, init);
      }) as typeof fetch;
      try { return await run(); } finally { globalThis.fetch = realFetch; }
    },
    close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }),
  };
}
