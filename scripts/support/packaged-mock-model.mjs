import { createServer } from "node:http";

import { respond } from "./packaged-mock-answers.mjs";

export const MOCK_KEY = "sk-packaged-check-7f3a91";
export const MOCK_MODEL = "packaged-check-model";

/**
 * An OpenAI-compatible model on this computer that follows a fixed script. It copies facts out
 * of the tool results the app sends, so a file the app cannot read cannot pass by luck.
 */
export async function startMockModel() {
  const seen = { keys: new Set(), requests: 0, parsed: {}, unexpected: [], notes: [], messages: [] };
  const server = createServer(async (request, response) => {
    let body = "";
    // A character split between two chunks would otherwise arrive broken.
    request.setEncoding("utf8");
    for await (const chunk of request) body += chunk;
    if (request.method === "GET" && request.url === "/v1/models") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ object: "list", data: [{ id: "packaged-check-embedding" }, { id: MOCK_MODEL }] }));
      return;
    }
    if (!request.url?.endsWith("/chat/completions")) {
      seen.unexpected.push(`${request.method} ${request.url}`);
      response.writeHead(404).end("{}");
      return;
    }
    seen.requests += 1;
    seen.keys.add((request.headers.authorization ?? "").replace(/^Bearer /u, ""));
    const input = JSON.parse(body);
    let answer;
    try { answer = respond(input, seen); } catch (error) {
      seen.notes.push(`script error: ${error.stack}`);
      answer = { text: `测试模型出错：${error.message}` };
    }
    // Without the long system prompt: what a failed run needs to be understood from its artifact.
    seen.messages.push({ request: seen.requests, answer, messages: input.messages.filter((item) => item.role !== "system") });
    seen.notes.push(`#${seen.requests} ${JSON.stringify(answer).slice(0, 400)}`);
    stream(response, input, answer, seen.requests);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return {
    seen,
    baseUrl: `http://127.0.0.1:${server.address().port}/v1`,
    close: () => new Promise((done) => { server.close(done); server.closeAllConnections(); }),
  };
}

function stream(response, input, answer, id) {
  const toolCalls = (answer.toolCalls ?? []).map((item, index) => ({
    index, id: `call_${id}_${index}`, type: "function",
    function: { name: item.name, arguments: JSON.stringify(item.args) },
  }));
  const usage = { prompt_tokens: 1000, completion_tokens: 100, total_tokens: 1100 };
  const base = { id: `check-${id}`, created: Math.floor(Date.now() / 1000), model: input.model };
  const finish = toolCalls.length ? "tool_calls" : "stop";
  if (!input.stream) {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ ...base, object: "chat.completion", usage, choices: [{ index: 0, finish_reason: finish,
      message: { role: "assistant", content: answer.text ?? null, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) } }] }));
    return;
  }
  response.writeHead(200, { "content-type": "text/event-stream" });
  const send = (delta, finishReason = null) => response.write(`data: ${JSON.stringify({
    ...base, object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason: finishReason }],
    ...(finishReason ? { usage } : {}),
  })}\n\n`);
  send({ role: "assistant", content: answer.text ?? "" });
  for (const item of toolCalls) send({ tool_calls: [item] });
  send({}, finish);
  response.end("data: [DONE]\n\n");
}
