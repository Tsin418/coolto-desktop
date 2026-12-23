import { randomUUID } from "node:crypto";

import { parseJsonWithRepair } from "@earendil-works/pi-ai";

export interface ToolCallDelta {
  index: number;
  id?: string;
  type: "function";
  function: { name?: string; arguments: string };
  extra_content?: unknown;
}
interface Call {
  index: number;
  /** As the service numbered and named it, which may be missing or shared with another call. */
  sourceIndex: number | undefined;
  sourceId: string;
  id: string;
  name: string;
  args: string;
  /** Arguments that came as text inside text, until that text is complete. */
  quoted: string;
}
type Fields = Record<string, unknown>;

/**
 * Puts the pieces of streamed tool calls in the form pi-ai puts together: an index and an id
 * of its own for each call, arguments as text. Services leave out either, use one index or
 * id for several calls, give each piece a new id, or send arguments as an object.
 */
export class ToolCallDeltas {
  readonly #calls: Call[] = [];
  readonly #usedIds: Set<string>;

  /** `usedIds`: those of the conversation so far. Some services start again at the same one. */
  public constructor(usedIds: Iterable<string>) {
    this.#usedIds = new Set(usedIds);
  }

  public get count(): number { return this.#calls.length; }

  /** Whether a call stops before its arguments end. pi-ai would fill in the rest and run it. */
  public get brokeOff(): boolean {
    return this.#calls.some((call) => call.quoted !== "" || (call.args !== "" && !isWhole(call.args)));
  }

  /** The id a call goes by here, for details the service sends about it separately. */
  public idFor(sourceId: string): string {
    return this.#calls.find((call) => call.sourceId === sourceId)?.id ?? sourceId;
  }

  public take(piece: Fields): ToolCallDelta | undefined {
    const fn = (piece.function ?? {}) as Fields;
    const id = textOf(piece.id);
    const name = textOf(fn.name);
    const index = typeof piece.index === "number" ? piece.index : undefined;
    const known = this.#find(index, id, name);
    const { args, quoted } = unquoted(known, argumentsOf(fn.arguments));
    if (known && !startsAnother(known, id, name, args)) {
      if (isRepeated(known, args)) return undefined;
      const added = known.args === "" && isEmpty(args) ? "" : args;
      known.args += added;
      known.quoted = quoted;
      const named = !known.name && name ? { name } : {};
      known.name ||= name;
      return { index: known.index, type: "function", function: { ...named, arguments: added }, ...extraOf(piece) };
    }
    if (!name && !id && !args) return undefined;
    const call: Call = { index: this.#calls.length, sourceIndex: index, sourceId: id, id: this.#ownId(id), quoted,
      name, args: isEmpty(args) ? "" : args };
    this.#calls.push(call);
    return { index: call.index, id: call.id, type: "function",
      function: { name, arguments: call.args }, ...extraOf(piece) };
  }

  #find(index: number | undefined, id: string, name: string): Call | undefined {
    if (index !== undefined) return this.#calls.findLast((call) => call.sourceIndex === index);
    const same = id ? this.#calls.findLast((call) => call.sourceId === id) : undefined;
    // Without an index and an id of its own, a piece without a name goes on with the last call.
    return same ?? (id && name ? undefined : this.#calls.at(-1));
  }

  #ownId(sourceId: string): string {
    let id = sourceId || `call_${randomUUID().replaceAll("-", "")}`;
    for (let again = 2; this.#usedIds.has(id); again += 1) id = `${sourceId}_${again}`;
    this.#usedIds.add(id);
    return id;
  }
}

/** One index for several calls: the last one is complete, and a named piece starts anew. */
function startsAnother(call: Call, id: string, name: string, args: string): boolean {
  if (!name || !call.name) return false;
  if (id && id === call.sourceId) return false;
  if (!isObject(call.args)) return call.args === "" && name !== call.name;
  return (id !== "" && call.sourceId !== "") || args !== call.args;
}

/** Some servers close with the whole call once more. Running it again could write twice. */
function isRepeated(call: Call, args: string): boolean {
  return args !== "" && isObject(call.args);
}

/** An object never begins with a quote; some models write their arguments as a JSON string of it. */
function unquoted(call: Call | undefined, added: string): { args: string; quoted: string } {
  if (call?.args || !(call?.quoted || added.startsWith('"'))) return { args: added, quoted: "" };
  const quoted = (call?.quoted ?? "") + added;
  try {
    return { args: String(JSON.parse(quoted)), quoted: "" };
  } catch {
    return { args: "", quoted };
  }
}

/** pi-ai reads no text as no arguments; relays send these first and the real ones later. */
function isEmpty(args: string): boolean {
  return /^\s*(?:null|\{\s*\})\s*$/u.test(args);
}

function isObject(text: string): boolean {
  if (!text.trimEnd().endsWith("}")) return false;
  try {
    return typeof JSON.parse(text) === "object";
  } catch {
    return false;
  }
}

/** As pi-ai reads finished arguments: it mends what a model wrote carelessly, not a missing end. */
function isWhole(args: string): boolean {
  try {
    parseJsonWithRepair(args);
    return true;
  } catch {
    return false;
  }
}

function argumentsOf(value: unknown): string {
  if (typeof value === "string") return value;
  return value && typeof value === "object" ? JSON.stringify(value) : "";
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
}

function extraOf(piece: Fields): { extra_content?: unknown } {
  return piece.extra_content ? { extra_content: piece.extra_content } : {};
}
