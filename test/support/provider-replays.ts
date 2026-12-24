// Replays of how OpenAI-compatible services answer a streamed chat completion. They are
// written from the services' public documentation and from known behaviour of their servers;
// none of them was recorded from a real account. Every function returns the bytes on the wire.
import type { MockAnswer } from "./provider-mock-server.js";

export interface Turn {
  reasoning?: string;
  text?: string;
  calls?: Array<{ name: string; args: object }>;
}
export type Service = (turn: Turn) => string[];

type Json = Record<string, unknown>;
export const DONE = "data: [DONE]\n\n";
export const event = (body: unknown) => `data: ${JSON.stringify(body)}\n\n`;
const parts = (text: string | undefined, size: number) =>
  text ? text.match(new RegExp(`[\\s\\S]{1,${size}}`, "gu")) ?? [] : [];
let serial = 0;
const nextId = () => String(serial += 1).padStart(6, "0");
const finish = (turn: Turn) => turn.calls?.length ? "tool_calls" : "stop";
const USAGE = { prompt_tokens: 900, completion_tokens: 40, total_tokens: 940 };
const envelope = (extra: Json = {}) => (delta: Json, reason: string | null = null, more: Json = {}) => event({
  id: "chatcmpl-9f2", object: "chat.completion.chunk", created: 1_766_000_000, model: "served", ...extra,
  choices: [{ index: 0, delta, logprobs: null, finish_reason: reason }], ...more,
});
/** The id and name first, then the arguments in small pieces. */
const splitCalls = (send: ReturnType<typeof envelope>, turn: Turn, id: () => string, later: Json = {}, size = 5) =>
  (turn.calls ?? []).flatMap((call, index) => [
    send({ tool_calls: [{ index, id: id(), type: "function", function: { name: call.name, arguments: "" } }] }),
    ...parts(JSON.stringify(call.args), size).map((text) =>
      send({ tool_calls: [{ index, ...later, function: { ...(later.function as Json), arguments: text } }] })),
  ]);
const wholeCalls = (send: ReturnType<typeof envelope>, turn: Turn, call: (index: number) => Json) =>
  (turn.calls ?? []).map(({ name, args }, index) => send({ role: "assistant", content: "",
    tool_calls: [{ type: "function", function: { name, arguments: JSON.stringify(args) }, ...call(index) }] }));

const openai: Service = (turn) => {
  const send = envelope({ service_tier: "default", system_fingerprint: "fp_1", obfuscation: "x8Kq" });
  return [send({ role: "assistant", content: turn.calls ? null : "", refusal: null }),
    ...parts(turn.text, 4).map((content) => send({ content })),
    ...splitCalls(send, turn, () => `call_${nextId()}AbCdEfGhIjKlMn`), send({}, finish(turn)),
    event({ id: "chatcmpl-9f2", object: "chat.completion.chunk", choices: [], usage: USAGE }), DONE];
};

const deepseek: Service = (turn) => {
  const send = envelope({ system_fingerprint: "fp_ds" });
  return [": keep-alive\n\n", ": keep-alive\n\n", send({ role: "assistant", content: null, reasoning_content: "" }),
    ...parts(turn.reasoning, 3).map((text) => send({ content: null, reasoning_content: text })),
    ...parts(turn.text, 3).map((content) => send({ content, reasoning_content: null })),
    ...splitCalls(send, turn, () => `call_00_${nextId()}`),
    send({ content: "", reasoning_content: null }, finish(turn), { usage: { ...USAGE, prompt_cache_hit_tokens: 640 } }), DONE];
};

/** Later pieces of a call carry an empty id; every chunk names the empty fields. */
const dashscope: Service = (turn) => {
  const send = envelope();
  return [send({ role: "assistant", content: "", reasoning_content: turn.reasoning ? "" : null }, null, { usage: null }),
    ...parts(turn.reasoning, 6).map((text) => send({ content: null, reasoning_content: text }, null, { usage: null })),
    ...parts(turn.text, 6).map((content) => send({ content, reasoning_content: null }, null, { usage: null })),
    ...splitCalls(send, turn, () => `call_${nextId()}`, { id: "", type: "function", function: { name: "" } }),
    send({ content: "" }, finish(turn), { usage: null }), event({ choices: [], object: "chat.completion.chunk", usage: USAGE }), DONE];
};

/** The id is built from the tool's name and its place, so it comes back in every turn. */
const moonshot: Service = (turn) => {
  const send = envelope();
  let index = -1;
  return [send({ role: "assistant", content: "" }),
    ...parts(turn.reasoning, 5).map((text) => send({ reasoning_content: text })),
    ...parts(turn.text, 5).map((content) => send({ content })),
    ...splitCalls(send, turn, () => `functions.${turn.calls![index += 1]!.name}:${index}`),
    event({ id: "chatcmpl-k", object: "chat.completion.chunk", model: "kimi",
      choices: [{ index: 0, delta: {}, finish_reason: finish(turn), usage: USAGE }] }), DONE];
};

const zhipu: Service = (turn) => {
  const send = (delta: Json, reason?: string, more: Json = {}) => event({ id: "20261223", created: 1_766_000_000, model: "glm",
    choices: [{ index: 0, ...(reason ? { finish_reason: reason } : {}), delta: { role: "assistant", ...delta } }], ...more });
  return [...parts(turn.reasoning, 4).map((text) => send({ reasoning_content: text })),
    ...parts(turn.text, 4).map((content) => send({ content })),
    ...(turn.calls ?? []).map(({ name, args }, index) => send({ tool_calls: [
      { id: `call_-81237${nextId()}`, index, type: "function", function: { name, arguments: JSON.stringify(args) } }] })),
    send({ content: "" }, finish(turn), { usage: USAGE }), DONE];
};

/** Reasoning in tags inside the text; the last chunk repeats the whole answer as `message`. */
const minimax: Service = (turn) => {
  const send = envelope({ input_sensitive: false, output_sensitive: false, base_resp: { status_code: 0, status_msg: "" } });
  const text = `${turn.reasoning ? `<think>\n${turn.reasoning}\n</think>\n\n` : ""}${turn.text ?? ""}`;
  return [...parts(text, 7).map((content) => send({ content, role: "assistant", name: "MiniMax AI", audio_content: "" })),
    ...wholeCalls(send, turn, (index) => ({ index, id: `call_function_${nextId()}_${index + 1}` })),
    send({}, finish(turn)),
    event({ object: "chat.completion", choices: [{ index: 0, finish_reason: finish(turn), message: { role: "assistant", content: text } }],
      usage: USAGE, base_resp: { status_code: 0, status_msg: "" } }), DONE];
};

const siliconflow: Service = (turn) => {
  const send = envelope({ system_fingerprint: "" });
  const usage = { usage: USAGE };
  return [send({ role: "assistant", content: null, reasoning_content: "" }, null, usage),
    ...parts(turn.reasoning, 5).map((text) => send({ content: null, reasoning_content: text, role: "assistant" }, null, usage)),
    ...parts(turn.text, 5).map((content) => send({ content, reasoning_content: null, role: "assistant" }, null, usage)),
    ...splitCalls(send, turn, () => nextId(), { id: null, type: null, function: { name: null } }),
    send({ content: "", reasoning_content: null, role: "assistant" }, finish(turn), usage), DONE];
};

const openrouter: Service = (turn) => {
  const send = envelope({ provider: "Upstream" });
  return [": OPENROUTER PROCESSING\n\n", ": OPENROUTER PROCESSING\n\n",
    ...parts(turn.reasoning, 5).map((text) => send({ role: "assistant", content: "", reasoning: text,
      reasoning_details: [{ type: "reasoning.text", text, format: "unknown", index: 0 }] })),
    ...parts(turn.text, 5).map((content) => send({ role: "assistant", content, reasoning: null })),
    ...splitCalls(send, turn, () => `tool_0_${nextId()}`), send({ role: "assistant", content: "" }, finish(turn)),
    event({ id: "gen-1", object: "chat.completion.chunk", provider: "Upstream", usage: USAGE,
      choices: [{ index: 0, delta: { role: "assistant", content: "" }, finish_reason: null }] }), DONE];
};

/** Calls come whole, all with index 0, and end with `stop`; the first one carries a signature. */
const gemini: Service = (turn) => {
  const send = envelope();
  return [...parts(turn.text, 30).map((content) => send({ role: "assistant", content })),
    ...wholeCalls(send, turn, (index) => ({ index: 0, id: `function-call-${nextId()}`,
      ...(index === 0 ? { extra_content: { google: { thought_signature: "CvcBAdHtim9TaWduYXR1cmU=" } } } : {}) })),
    send({ role: "assistant" }, "stop", { usage: USAGE }), DONE];
};

const ollama: Service = (turn) => {
  const send = envelope({ system_fingerprint: "fp_ollama" });
  return [...parts(turn.reasoning, 4).map((reasoning) => send({ role: "assistant", content: "", reasoning })),
    ...parts(turn.text, 4).map((content) => send({ role: "assistant", content })),
    ...wholeCalls(send, turn, (index) => ({ index, id: `call_${nextId()}` })),
    send({ role: "assistant", content: "" }, finish(turn)), event({ choices: [], object: "chat.completion.chunk", usage: USAGE }), DONE];
};

/** "Separate reasoning" is off, so the tags stay in the text. */
const lmstudio: Service = (turn) => {
  const send = envelope({ system_fingerprint: "qwen" });
  const text = `${turn.reasoning ? `<think>${turn.reasoning}</think>\n\n` : ""}${turn.text ?? ""}`;
  return [...parts(text, 3).map((content) => send({ role: "assistant", content })),
    ...splitCalls(send, turn, () => String(365_174_485 + Number(nextId())), { type: "function" }), send({}, finish(turn)), DONE];
};

/** Older vLLM: a new random id on every piece of the same call. */
const vllm: Service = (turn) => {
  const send = envelope();
  return [send({ role: "assistant", content: "" }),
    ...parts(turn.reasoning, 4).map((text) => send({ reasoning_content: text })),
    ...parts(turn.text, 4).map((content) => send({ content })),
    ...(turn.calls ?? []).flatMap(({ name, args }, index) => [
      send({ tool_calls: [{ index, id: `chatcmpl-tool-${nextId()}`, type: "function", function: { name } }] }),
      ...parts(JSON.stringify(args), 5).map((text) => send({ tool_calls: [
        { index, id: `chatcmpl-tool-${nextId()}`, type: "function", function: { arguments: text } }] }))]),
    event({ id: "chatcmpl-v", object: "chat.completion.chunk", choices: [
      { index: 0, delta: { content: "" }, logprobs: null, finish_reason: finish(turn), stop_reason: null }] }),
    event({ choices: [], usage: USAGE }), DONE];
};

/** Ark: thinking models put their reasoning in `reasoning_content`; usage comes alone at the end. */
const volcengine: Service = (turn) => {
  const send = envelope({ service_tier: "default" });
  return [send({ role: "assistant", content: "" }),
    ...parts(turn.reasoning, 5).map((text) => send({ role: "assistant", content: "", reasoning_content: text })),
    ...parts(turn.text, 5).map((content) => send({ role: "assistant", content })),
    ...splitCalls(send, turn, () => `call_${nextId()}qwertyuiop`), send({ role: "assistant", content: "" }, finish(turn)),
    event({ object: "chat.completion.chunk", choices: [], usage: USAGE }), DONE];
};

/** Calls come whole, and the usage with the last chunk. */
const qianfan: Service = (turn) => {
  const send = envelope();
  return [...parts(turn.reasoning, 5).map((text) => send({ reasoning_content: text })),
    ...parts(turn.text, 5).map((content) => send({ content })),
    ...wholeCalls(send, turn, (index) => ({ index, id: `${nextId()}-2ad0` })),
    send({}, finish(turn), { usage: USAGE }), DONE];
};

const tokenhub: Service = (turn) => {
  const send = envelope();
  return [send({ role: "assistant", content: "" }),
    ...parts(turn.reasoning, 5).map((text) => send({ reasoning_content: text })),
    ...parts(turn.text, 5).map((content) => send({ content })),
    ...splitCalls(send, turn, () => `chatcmpl-tool-${nextId()}`), send({}, finish(turn), { usage: USAGE }), DONE];
};

/** Claude's compatibility layer: no reasoning in the answer, and no detail in the usage. */
const anthropic: Service = (turn) => {
  const send = envelope();
  return [send({ role: "assistant", content: "" }), ...parts(turn.text, 5).map((content) => send({ content })),
    ...splitCalls(send, turn, () => `toolu_01${nextId()}`), send({}, finish(turn)),
    event({ id: "msg_01", object: "chat.completion.chunk", choices: [], usage: USAGE }), DONE];
};

/** A relay that ignores `stream` and answers with one document, sometimes without an index or a reason. */
const relay: Service = (turn) => [JSON.stringify({ id: "r-1", object: "chat.completion", choices: [{ index: 0,
  message: { role: "assistant", content: turn.text ?? null, ...(turn.reasoning ? { reasoning_content: turn.reasoning } : {}),
    ...(turn.calls?.length ? { tool_calls: turn.calls.map(({ name, args }) => ({ id: `call_${nextId()}`, type: "function",
      function: { name, arguments: JSON.stringify(args) } })) } : {}) },
  finish_reason: null }], usage: USAGE })];

export const SERVICES = { volcengine, qianfan, tokenhub, anthropic, relay, openai, deepseek, dashscope, moonshot, zhipu, minimax, siliconflow, openrouter,
  gemini, ollama, lmstudio, vllm } as const satisfies Record<string, Service>;
export type ServiceName = keyof typeof SERVICES;

/** The address the app would be given for each service; tests redirect it to the loopback server. */
export const ADDRESSES: Record<ServiceName, string> = {
  openai: "https://api.openai.com/v1", deepseek: "https://api.deepseek.com",
  dashscope: "https://dashscope.aliyuncs.com/compatible-mode/v1", moonshot: "https://api.moonshot.cn/v1",
  zhipu: "https://open.bigmodel.cn/api/paas/v4", minimax: "https://api.minimax.cn/v1",
  siliconflow: "https://api.siliconflow.cn/v1", openrouter: "https://openrouter.ai/api/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai", ollama: "http://localhost:11434/v1",
  lmstudio: "http://localhost:1234/v1", vllm: "http://localhost:8000/v1",
  volcengine: "https://ark.cn-beijing.volces.com/api/v3", qianfan: "https://qianfan.baidubce.com/v2",
  tokenhub: "https://tokenhub.tencentmaas.com/v1", anthropic: "https://api.anthropic.com/v1",
  relay: "https://relay.example/v1",
};

export interface Wire {
  crlf?: boolean;
  /** Sends the bytes in pieces of this size, which also cuts inside a UTF-8 character. */
  bytes?: number;
  /** Drops the connection instead of ending the answer. */
  cut?: boolean;
  delayMs?: number;
  contentType?: string;
}

/** Puts prepared events on the wire. */
export const stream = (events: string[], wire: Wire = {}): MockAnswer => async (_request, response) => {
  if (wire.delayMs) await new Promise((resolve) => setTimeout(resolve, wire.delayMs));
  const type = events[0]?.startsWith("{") ? "application/json" : "text/event-stream; charset=utf-8";
  response.writeHead(200, { "content-type": wire.contentType ?? type });
  const bytes = Buffer.from(wire.crlf ? events.join("").replaceAll("\n", "\r\n") : events.join(""), "utf8");
  const size = wire.bytes ?? Math.max(1, bytes.length);
  for (let start = 0; start < bytes.length; start += size) {
    response.write(bytes.subarray(start, start + size));
    if (wire.bytes) await new Promise((resolve) => setImmediate(resolve));
  }
  if (!wire.cut) return void response.end();
  await new Promise((resolve) => setTimeout(resolve, 20));
  response.destroy();
};
export const replay = (service: ServiceName, turn: Turn, wire?: Wire): MockAnswer =>
  (request, response) => stream(SERVICES[service](turn), wire)(request, response);

/** Chunks for the odd shapes that are not one service's habit. */
export const chunk = envelope();
