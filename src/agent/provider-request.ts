import {
  createAssistantMessageEventStream,
  type AssistantMessage,
  type AssistantMessageEventStream,
  type SimpleStreamOptions,
} from "@earendil-works/pi-ai";

import type { ProviderRequestOutcome } from "./provider-error-message.js";

type FetchFunction = NonNullable<SimpleStreamOptions["fetch"]>;

/**
 * Local servers run without a key. pi-ai refuses to start without one, so it gets a
 * placeholder, and the header that would carry it is dropped.
 */
export const WITHOUT_KEY = { apiKey: "unused", headers: { Authorization: null } } as const;

/** Notes what happened to the request: pi-ai's error keeps neither the cause nor the status apart. */
export function observedFetch(
  base: FetchFunction | undefined,
  outcome: ProviderRequestOutcome,
): FetchFunction {
  return async (input, init) => {
    outcome.sent = true;
    try {
      const response = await (base ?? globalThis.fetch)(input, init);
      outcome.status = response.status;
      outcome.contentType = response.headers.get("content-type") ?? "";
      return response;
    } catch (error: unknown) {
      const code = failureCode(error);
      if (code) outcome.failure = code;
      throw error;
    }
  };
}

/** The same stream, with the error text of a failed (not stopped) request replaced. */
export function withReadableErrors(
  source: AssistantMessageEventStream,
  describe: (message: AssistantMessage) => string,
): AssistantMessageEventStream {
  const readable = createAssistantMessageEventStream();
  void (async () => {
    for await (const event of source) {
      readable.push(event.type === "error" && event.reason === "error"
        ? { ...event, error: { ...event.error, errorMessage: describe(event.error) } }
        : event);
    }
    readable.end();
  })();
  return readable;
}

/** `localhost` is tried over IPv6 and IPv4; the reasons then sit in an AggregateError. */
function failureCode(error: unknown): string | undefined {
  const cause = (error as { cause?: { code?: unknown; errors?: Array<{ code?: unknown }> } } | undefined)?.cause;
  const code = cause?.code ?? cause?.errors?.[0]?.code;
  return typeof code === "string" ? code : undefined;
}
