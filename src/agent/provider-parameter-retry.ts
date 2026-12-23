import type { SimpleStreamOptions } from "@earendil-works/pi-ai";

type FetchFunction = NonNullable<SimpleStreamOptions["fetch"]>;
type RequestBody = NonNullable<Parameters<FetchFunction>[1]>["body"];
type Body = Record<string, unknown>;
/** One change to the request that a service asked for. Applying it twice changes nothing. */
interface Fix { field: string; apply(body: Body): Body }

/** What each model of each address refused, for as long as the app runs. */
const learned = new Map<string, Fix[]>();
const LIMIT_FIELDS = ["max_tokens", "max_completion_tokens"] as const;
/** Smaller numbers in an error text are examples or lower bounds, not a usable reply limit. */
const SMALLEST_LIMIT = 256;
const MAX_FIXES = 3;

/**
 * Sends the request and, when the service refuses one of its optional fields (400 or 422
 * naming the field), sends it again without that field. A model that is not in pi-ai's
 * catalogue is only known by its answers. Each field is changed at most once per request, so
 * this ends; a change that worked is used from the first request on for the same model.
 */
export function parameterTolerantFetch(base: FetchFunction | undefined, provider: string): FetchFunction {
  return async (input, init) => {
    const send = (body: RequestBody) => (base ?? globalThis.fetch)(input, { ...init, body: body ?? null });
    const original = parseBody(init?.body);
    if (!original) return send(init?.body);
    const known = learned.get(provider) ?? [];
    const fixes = [...known];
    const changed = () => fixes.reduce((body, fix) => fix.apply(body), original);
    let response = await send(fixes.length > 0 ? JSON.stringify(changed()) : init?.body);
    while (response.status === 400 || response.status === 422) {
      const fix = refusedField(await response.clone().text(), changed());
      const tried = fixes.slice(known.length);
      if (!fix || tried.length === MAX_FIXES || tried.some(({ field }) => field === fix.field)) return response;
      fixes.push(fix);
      response = await send(JSON.stringify(changed()));
    }
    if (response.ok && fixes.length > known.length) learned.set(provider, fixes);
    return response;
  };
}

/** For tests: a new process has learned nothing. */
export function forgetLearnedParameters(): void {
  learned.clear();
}

function refusedField(answer: string, body: Body): Fix | undefined {
  // The conversation is too long: a smaller reply limit learned here would outlive it.
  if (/context (?:length|window|size)|上下文/iu.test(answer)) return undefined;
  if (names(answer, "reasoning_content")) return reasoningContentFix(body);
  if (names(answer, "thought_signature")) return signatureFix(body);
  if (names(answer, "reasoning_effort")) return effortFix(answer, body);
  const limit = LIMIT_FIELDS.find((field) => field in body && names(answer, field));
  if (limit) return limitFix(answer, limit, Number(body[limit]));
  const optional = ["temperature", "stream_options", "tool_choice"].find((field) => field in body && names(answer, field));
  return optional ? { field: optional, apply: (current) => without(current, optional) } : undefined;
}

function limitFix(answer: string, field: typeof LIMIT_FIELDS[number], sent: number): Fix {
  const allowed = Math.max(...(answer.match(/\d+/gu) ?? []).map(Number)
    .filter((value) => value >= SMALLEST_LIMIT && value < sent));
  if (Number.isFinite(allowed)) {
    return { field: "limit", apply: (body) => ({ ...body, [field]: Math.min(allowed, Number(body[field] ?? allowed)) }) };
  }
  const other = LIMIT_FIELDS.find((name) => name !== field)!;
  if (!names(answer, other)) return { field: "limit", apply: (body) => without(body, field) };
  return { field, apply: (body) => field in body ? { ...without(body, field), [other]: body[field] } : body };
}

/** Some models take tools only with reasoning off; others do not know the field at all. */
function effortFix(answer: string, body: Body): Fix | undefined {
  if (/\bnone\b/iu.test(answer) && body.reasoning_effort !== "none") {
    return { field: "reasoning_effort", apply: (current) => ({ ...current, reasoning_effort: "none" }) };
  }
  return "reasoning_effort" in body
    ? { field: "reasoning_effort", apply: (current) => without(current, "reasoning_effort") } : undefined;
}

/** Thinking models want their reasoning back; answers from before a model change have none. */
function reasoningContentFix(body: Body): Fix | undefined {
  if (!Array.isArray(body.messages)) return undefined;
  return { field: "reasoning_content", apply: (current) => ({ ...current,
    messages: (current.messages as Body[]).map((message) => message.role === "assistant"
      && message.reasoning_content === undefined ? { ...message, reasoning_content: "" } : message) }) };
}

/** Gemini wants its signature on the first call of a turn; calls of another model have none. */
function signatureFix(body: Body): Fix | undefined {
  if (!Array.isArray(body.messages)) return undefined;
  const signed = (call: Body, index: number) => index > 0 || call.extra_content ? call
    : { ...call, extra_content: { google: { thought_signature: "skip_thought_signature_validator" } } };
  return { field: "thought_signature", apply: (current) => ({ ...current,
    messages: (current.messages as Body[]).map((message) => Array.isArray(message.tool_calls)
      ? { ...message, tool_calls: message.tool_calls.map(signed) } : message) }) };
}

function names(answer: string, field: string): boolean {
  return new RegExp(`(?<![a-z_])${field}(?![a-z_])`, "iu").test(answer);
}

function without(body: Body, field: string): Body {
  const { [field]: _refused, ...rest } = body;
  return rest;
}

function parseBody(body: RequestBody): Body | undefined {
  if (typeof body !== "string") return undefined;
  try {
    const parsed = JSON.parse(body) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Body : undefined;
  } catch {
    return undefined;
  }
}
