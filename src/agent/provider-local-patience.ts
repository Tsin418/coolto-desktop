import type { SimpleStreamOptions } from "@earendil-works/pi-ai";

type FetchFunction = NonNullable<SimpleStreamOptions["fetch"]>;
interface Dispatcher { constructor: new (options: { headersTimeout: number; bodyTimeout: number }) => object }

/** Until the first word. Stop ends it at any time. */
export const LOCAL_FIRST_WORD_MS = 60 * 60_000;
/** Where Node keeps the connections of its built-in fetch. */
const NODE_CONNECTIONS = Symbol.for("undici.globalDispatcher.1");
let patient: object | undefined;

/**
 * A model on this computer reads about 25,000 tokens of instructions before its first word,
 * which takes many minutes without a graphics card. Node's fetch gives up after five, and the
 * retry began again from the start. Without Node's connections in reach nothing changes.
 */
export function localPatience(base: FetchFunction | undefined): FetchFunction {
  return (input, init) => {
    const dispatcher = patient ??= patientConnections();
    return (base ?? globalThis.fetch)(input, dispatcher ? { ...init, dispatcher } as typeof init : init);
  };
}

function patientConnections(): object | undefined {
  try {
    void new Headers();
    const connections = (globalThis as Record<symbol, unknown>)[NODE_CONNECTIONS] as Dispatcher | undefined;
    return connections && new connections.constructor({ headersTimeout: 0, bodyTimeout: 0 });
  } catch {
    return undefined;
  }
}
