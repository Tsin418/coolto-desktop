import type { EventRewriter } from "./provider-event-stream.js";
import { endsUnopenedReasoning, ReasoningTags, type SplitText } from "./provider-reasoning-tags.js";
import { refusalIn, type ProviderRefusal } from "./provider-refusal.js";
import { isArkAddress } from "./provider-address.js";
import { CARRIED_ENCRYPTED } from "./provider-thinking-replay.js";
import { ToolCallDeltas } from "./provider-tool-call-deltas.js";
import { WrittenCalls } from "./provider-written-calls.js";

export type Fields = Record<string, unknown>;

/** Marks what a service attached to a tool call, carried through pi-ai in its `reasoning_details`. */
export const CARRIED_EXTRA = "coolto-extra-content";

const FINISH_REASONS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^(?:stop|end|eos|eos_token|end_turn|stop_sequence|stop_token|completed?)$/u, "stop"],
  [/^(?:length|max_tokens|max_length|max_output_tokens)$/u, "length"],
  [/^(?:tool_calls?|tool_use|function_calls?)$/u, "tool_calls"],
  [/^(?:content_filter|sensitive|safety|blocklist|prohibited_content|refusal|image_safety|spii)$/u, "content_filter"],
];

export interface AnswerObserver {
  /** The service reported an error after it had answered with status 200. */
  refused(refusal: ProviderRefusal): void;
  /** The model wrote its tool call into the text. */
  wroteCall(): void;
}

/** Which models start their reply inside reasoning, learned from an earlier reply. */
const startsInReasoning = new Set<string>();

/**
 * Turns the chunks of any Chat Completions service into the ones pi-ai reads: reasoning in its
 * own field, whole tool calls with an index and an id, a known finish_reason, errors as errors.
 */
export class AnswerStream implements EventRewriter {
  readonly #calls: ToolCallDeltas;
  readonly #tags: ReasoningTags;
  readonly #written: WrittenCalls;
  #text = "";
  #envelope: Fields = {};
  #finished = false;
  #encrypted = "";
  closed = false;

  public constructor(
    private readonly provider: string,
    request: Fields | undefined,
    private readonly observer: AnswerObserver,
  ) {
    this.#calls = new ToolCallDeltas(callIdsIn(request));
    this.#written = new WrittenCalls(toolNamesIn(request));
    this.#tags = new ReasoningTags(startsInReasoning.has(provider));
  }

  public get complete(): boolean { return this.#finished; }

  public event(data: string, name: string): string[] {
    if (data.trimStart().startsWith("[DONE]")) {
      this.closed = true;
      return this.#finished ? [] : this.#finish(null);
    }
    let chunk: unknown;
    try {
      chunk = JSON.parse(data);
    } catch {
      return this.#refuse({ message: "", raw: data, status: 502 });
    }
    const refusal = refusalIn(chunk, name === "error");
    if (refusal) return this.#refuse(refusal);
    if (!chunk || typeof chunk !== "object") return [];
    return this.#chunk(chunk as Fields);
  }

  public end(): string[] {
    // Without a finish_reason the answer broke off: pi-ai reports that itself.
    return this.#finished || this.closed ? [] : this.#deltas(this.#rest());
  }

  #chunk(chunk: Fields): string[] {
    const { choices, usage, ...envelope } = chunk;
    this.#envelope = envelope;
    const choice = (Array.isArray(choices) ? choices[0] : undefined) as Fields | undefined;
    const used = usage ?? choice?.usage;
    // `message` instead of `delta`: the whole answer at once, or once more at the end.
    const delta = (choice?.delta ?? (this.#untouched ? choice?.message : undefined) ?? {}) as Fields;
    const reason = this.#finished ? undefined : canonicalReason(choice?.finish_reason);
    const { content, tool_calls: calls, reasoning_details: details, encrypted_content: encrypted, ...rest } = delta;
    // Ark sends it whole, once, between the reasoning and the answer.
    if (typeof encrypted === "string" && encrypted && isArkAddress(this.provider.split("\n")[0]!)) this.#encrypted = encrypted;
    const events = [
      ...(hasReasoning(rest) ? [this.#event(rest)] : []),
      ...this.#deltas(this.#split(content)),
      ...this.#toolCalls(calls, details),
      ...(reason ? this.#finish(reason) : []),
    ];
    return used ? [...events, JSON.stringify({ ...envelope, choices: [], usage: used })] : events;
  }

  get #untouched(): boolean { return !this.#finished && this.#text === "" && this.#calls.count === 0; }

  #split(content: unknown): SplitText {
    const { reasoning: listed, text: added } = partsOf(content);
    const { reasoning, text } = this.#tags.push(added);
    return { reasoning: listed + reasoning, text: this.#written.push(text) };
  }

  #rest(): SplitText {
    const { reasoning, text } = this.#tags.end();
    return { reasoning, text: this.#written.push(text) };
  }

  #finish(reason: string | null): string[] {
    const rest = this.#rest();
    const { text, written } = this.#written.end();
    const events = this.#deltas({ ...rest, text: rest.text + text });
    if (this.#tags.guessedWrong) startsInReasoning.delete(this.provider);
    if (endsUnopenedReasoning(this.#text)) startsInReasoning.add(this.provider);
    if (written && this.#calls.count === 0) {
      this.observer.wroteCall();
      return [...events, ...this.#fail()];
    }
    this.#finished = true;
    // A stream that just ends does not say why. With a call half written, it was cut off.
    const last = reason === null && this.#calls.brokeOff ? "length"
      : reason === null || reason === "stop" || reason === "tool_calls"
        ? this.#calls.count > 0 ? "tool_calls" : "stop" : reason;
    return [...events, this.#event({}, last)];
  }

  #toolCalls(calls: unknown, details: unknown): string[] {
    const events: string[] = [];
    for (const piece of Array.isArray(calls) ? calls : []) {
      const call = piece && typeof piece === "object" ? this.#calls.take(piece as Fields) : undefined;
      if (!call) continue;
      const { extra_content: extra, ...delta } = call;
      const id = delta.id ?? this.#calls.idFor(String((piece as Fields).id ?? ""));
      const carried = extra ? { format: CARRIED_EXTRA, data: JSON.stringify(extra) }
        : this.#encrypted && delta.id ? { format: CARRIED_ENCRYPTED, data: this.#encrypted } : undefined;
      if (carried?.format === CARRIED_ENCRYPTED) this.#encrypted = "";
      events.push(this.#event({ tool_calls: [delta],
        ...(carried ? { reasoning_details: [{ type: "reasoning.encrypted", ...carried, id }] } : {}) }));
    }
    if (Array.isArray(details) && details.length > 0) {
      events.push(this.#event({ reasoning_details: details.map((detail: Fields) =>
        typeof detail?.id === "string" ? { ...detail, id: this.#calls.idFor(detail.id) } : detail) }));
    }
    return events;
  }

  #deltas({ reasoning, text }: SplitText): string[] {
    this.#text += text;
    return [...(reasoning ? [this.#event({ reasoning_content: reasoning })] : []),
      ...(text ? [this.#event({ content: text })] : [])];
  }

  #event(delta: Fields, reason: string | null = null): string {
    return JSON.stringify({ ...this.#envelope, choices: [{ index: 0, delta, finish_reason: reason }] });
  }

  #refuse(refusal: ProviderRefusal): string[] {
    this.observer.refused(refusal);
    return this.#fail();
  }

  #fail(): string[] {
    this.closed = true;
    return [JSON.stringify({ error: { message: "The service ended the answer with an error." } })];
  }
}

function canonicalReason(value: unknown): string | undefined {
  if (typeof value !== "string" || !value || value === "null") return undefined;
  const reason = value.toLowerCase();
  return FINISH_REASONS.find(([pattern]) => pattern.test(reason))?.[1] ?? reason;
}

/** Some services send the content as a list of parts, with the reasoning as one of them. */
function partsOf(content: unknown): SplitText {
  const out: SplitText = { reasoning: "", text: "" };
  if (typeof content === "string") return { ...out, text: content };
  for (const part of Array.isArray(content) ? content as Array<Fields | string> : []) {
    if (typeof part === "string") out.text += part;
    else if (typeof part?.text === "string") out.text += part.text;
    else if (part?.thinking) out.reasoning += typeof part.thinking === "string" ? part.thinking : partsOf(part.thinking).text;
  }
  return out;
}

function hasReasoning(delta: Fields): boolean {
  return ["reasoning_content", "reasoning", "reasoning_text"].some((field) => typeof delta[field] === "string" && delta[field]);
}

function callIdsIn(request: Fields | undefined): string[] {
  const messages = Array.isArray(request?.messages) ? request.messages as Fields[] : [];
  return messages.flatMap(({ tool_calls: calls }) =>
    Array.isArray(calls) ? calls.map((call: Fields) => String(call.id)) : []);
}

function toolNamesIn(request: Fields | undefined): string[] {
  const tools = Array.isArray(request?.tools) ? request.tools as Fields[] : [];
  return tools.map((tool) => String((tool.function as Fields | undefined)?.name ?? "")).filter(Boolean);
}
