import type { SimpleStreamOptions } from "@earendil-works/pi-ai";

import { AnswerStream, CARRIED_EXTRA, type AnswerObserver, type Fields } from "./provider-answer-stream.js";
import { rewriteEvents } from "./provider-event-stream.js";
import { refusalFrom } from "./provider-refusal.js";
import { CARRIED_ENCRYPTED } from "./provider-thinking-replay.js";

type FetchFunction = NonNullable<SimpleStreamOptions["fetch"]>;
type RequestBody = NonNullable<Parameters<FetchFunction>[1]>["body"];

/**
 * Every service streams its answers a little differently. pi-ai reads OpenAI's own form, so an
 * answer is brought into that form on its way in, and what a service attached to a tool call
 * goes back with it. `provider` names the model and its address.
 */
export function tidyAnswers(base: FetchFunction, provider: string, observer: AnswerObserver): FetchFunction {
  return async (input, init) => {
    const request = parsedRequest(init?.body);
    const changed = request && withCarriedExtras(request);
    const response = await base(input, changed ? { ...init, body: JSON.stringify(changed) } : init);
    if (!response.ok) {
      observer.refused(refusalFrom(await response.clone().text().catch(() => "")));
      return response;
    }
    const type = response.headers.get("content-type") ?? "";
    // A web page: the address is wrong, and the error text says so.
    if (!response.body || type.includes("html")) return response;
    const body = type.includes("json") ? eventsOf(await response.text()) : await eventsFrom(response.body);
    return new Response(rewriteEvents(body, new AnswerStream(provider, request, observer)),
      { status: response.status, headers: { "content-type": "text/event-stream" } });
  };
}

/** A relay may label a whole JSON answer as an event stream: no event line starts with a brace. */
async function eventsFrom(stream: ReadableStream<Uint8Array>): Promise<ReadableStream<Uint8Array>> {
  const [look, body] = stream.tee();
  const reader = look.getReader();
  const decoder = new TextDecoder();
  let start = "";
  while (!start) {
    const { done, value } = await reader.read();
    if (done) break;
    start = decoder.decode(value, { stream: true }).trimStart();
  }
  void reader.cancel();
  return start.startsWith("{") ? eventsOf(await new Response(body).text()) : body;
}

/** The whole answer, or an error, as one JSON document although a stream was asked for. */
function eventsOf(text: string): ReadableStream<Uint8Array> {
  let events = text;
  try {
    events = `data: ${JSON.stringify(JSON.parse(text))}\n\ndata: [DONE]\n\n`;
  } catch { /* An event stream under the wrong content type. */ }
  return new Response(events).body!;
}

/**
 * Gemini signs its tool calls and Ark encrypts its reasoning; both refuse or answer worse
 * without it. pi-ai keeps such data with the call when it comes as `reasoning_details`; here
 * it returns to its own field.
 */
function withCarriedExtras(request: Fields): Fields | undefined {
  let changed = false;
  const carried = ({ format }: Fields) => format === CARRIED_EXTRA || format === CARRIED_ENCRYPTED;
  const messages = (Array.isArray(request.messages) ? request.messages as Fields[] : []).map((message) => {
    const { reasoning_details: details, ...rest } = message;
    if (!Array.isArray(details) || !(details as Fields[]).some(carried)) return message;
    changed = true;
    const extras = new Map((details as Fields[]).filter(({ format }) => format === CARRIED_EXTRA)
      .map(({ id, data }) => [id, JSON.parse(String(data)) as unknown]));
    const encrypted = (details as Fields[]).find(({ format }) => format === CARRIED_ENCRYPTED)?.data;
    const others = (details as Fields[]).filter((detail) => !carried(detail));
    return { ...rest, ...(others.length > 0 ? { reasoning_details: others } : {}),
      ...(encrypted ? { encrypted_content: encrypted } : {}),
      tool_calls: (rest.tool_calls as Fields[] | undefined)?.map((call) =>
        extras.has(call.id) ? { ...call, extra_content: extras.get(call.id) } : call) };
  });
  return changed ? { ...request, messages } : undefined;
}

function parsedRequest(body: RequestBody): Fields | undefined {
  if (typeof body !== "string") return undefined;
  try {
    return JSON.parse(body) as Fields;
  } catch {
    return undefined;
  }
}
