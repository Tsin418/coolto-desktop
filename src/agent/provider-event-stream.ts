/** Decides what the reader of a rewritten event stream gets to see. */
export interface EventRewriter {
  /** The events to pass on for one received event; `name` is its `event:` field. */
  event(data: string, name: string): string[];
  /** Whether everything that matters has arrived. */
  readonly complete: boolean;
  /** Whether nothing more will come, although the connection may stay open. */
  readonly closed: boolean;
  /** What is still held back when the stream ends. */
  end(): string[];
}

/** How long a finished connection may take to close by itself, so it can be used again. */
const CLOSE_WAIT_MS = 1_000;

/**
 * Passes an event stream through `rewriter`. Lines may end in LF, CRLF or CR, a piece may end
 * inside a character, comments and events without data are left out, and the last event counts
 * even when no empty line closes it.
 */
export function rewriteEvents(
  body: ReadableStream<Uint8Array>,
  rewriter: EventRewriter,
): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let rest = "";
  let data: string[] = [];
  let name = "";

  const take = (line: string): string[] => {
    if (line) {
      const [, field = "", value = ""] = /^([^:]*):? ?([\s\S]*)$/u.exec(line) ?? [];
      if (field === "data") data.push(value);
      if (field === "event") name = value;
      return [];
    }
    const event = data.join("\n");
    const events = event.trim() && !rewriter.closed ? rewriter.event(event, name) : [];
    data = [];
    name = "";
    return events;
  };
  const read = (text: string): string[] => {
    rest += text;
    const events: string[] = [];
    // A CR at the very end may be the first half of a CRLF.
    const lineEnd = /\r\n|\n|\r(?!$)/gu;
    let start = 0;
    for (let match = lineEnd.exec(rest); match; match = lineEnd.exec(rest)) {
      events.push(...take(rest.slice(start, match.index)));
      start = lineEnd.lastIndex;
    }
    rest = rest.slice(start);
    return events;
  };

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const send = (events: string[]) => {
        for (const event of events) controller.enqueue(encoder.encode(`data: ${event}\n\n`));
        return events.length > 0;
      };
      try {
        for (;;) {
          const { value, done } = await reader.read();
          const sent = send(read(done ? `${decoder.decode()}\n\n` : decoder.decode(value, { stream: true })));
          if (done || rewriter.closed) {
            send(rewriter.end());
            controller.close();
            if (!done) void letGo(reader);
            return;
          }
          if (sent) return;
        }
      } catch (error: unknown) {
        // A connection that drops after the last word took nothing from the answer.
        if (!rewriter.complete) return controller.error(error);
        send(rewriter.end());
        controller.close();
      }
    },
    cancel: (reason) => reader.cancel(reason),
  });
}

async function letGo(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<void> {
  const timer = setTimeout(() => { void reader.cancel().catch(() => undefined); }, CLOSE_WAIT_MS);
  try {
    while (!(await reader.read()).done);
  } catch { /* It is over either way. */ } finally {
    clearTimeout(timer);
  }
}
