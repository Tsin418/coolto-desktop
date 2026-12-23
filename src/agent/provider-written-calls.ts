import { openEnd } from "./provider-reasoning-tags.js";

/** How models mark a tool call. A server that knows the model turns these into real calls. */
const MARKERS = [
  "<tool_call>", "<|tool_call>", "<tool_calls>", "<function_calls>", "<function=", "<invoke name=",
  "<minimax:tool_call>", "<｜tool▁calls▁begin｜>", "<｜tool▁call▁begin｜>", "<｜DSML｜",
  "<|tool_calls_section_begin|>", "<|tool_call_begin|>", "[TOOL_CALLS]", "<|python_tag|>",
];
/** The same call as plain JSON at the beginning of a line, in a code block or not. */
const JSON_CALL = /(?:^|\n)[ \t]*(?:```\w*\s*)?\[?\s*\{\s*"(?:name|tool|tool_name|function|type|action)"\s*:/u;
const JSON_START = /(?:^|\n)[ \t]*(?:`{1,3}\w*\s*|```\w*\s*\[?\s*(?:\{[^:]*)?|\[\s*(?:\{[^:]*)?|\{[^:]*)$/u;
/** By then it is clear whether a line that starts like JSON is a call. */
const JSON_DOUBT = 60;

/**
 * Holds back text that looks like a tool call. It is not run: the text may as well quote a
 * web page. When it does name one of the app's tools, the user is told instead of shown it.
 */
export class WrittenCalls {
  readonly #tools: readonly string[];
  #held = "";
  #sent = "";
  #marked: "tag" | "json" | undefined;

  public constructor(tools: readonly string[]) {
    this.#tools = tools;
  }

  /** Returns the text that can be shown. */
  public push(added: string): string {
    if (this.#tools.length === 0) return added;
    this.#held += added;
    if (this.#marked) return "";
    return this.#release(this.#start() ?? this.#doubtful());
  }

  /** The held text, unless it is a call of a known tool. */
  public end(): { text: string; written: boolean } {
    const held = this.#held;
    this.#held = "";
    const before = this.#marked === "json" ? '"(?:name|tool|tool_name|function|action)"\\s*:\\s*"' : "(?<![\\w-])";
    const written = this.#marked !== undefined && this.#tools.some((tool) =>
      new RegExp(`${before}${tool.replace(/[^\w]/gu, "\\$&")}(?![\\w-])`, "u").test(held));
    return { text: written ? "" : held, written };
  }

  #start(): number | undefined {
    const tags = MARKERS.map((marker) => this.#held.indexOf(marker)).filter((place) => place >= 0);
    if (tags.length > 0) {
      this.#marked = "tag";
      return Math.min(...tags);
    }
    const context = this.#lineContext();
    const json = JSON_CALL.exec(context);
    if (!json) return undefined;
    this.#marked = "json";
    return Math.max(0, json.index - (context.length - this.#held.length));
  }

  #doubtful(): number {
    const context = this.#lineContext();
    const json = JSON_START.exec(context);
    const held = Math.max(openEnd(this.#held, MARKERS),
      json && context.length - json.index <= JSON_DOUBT ? context.length - json.index : 0);
    return Math.max(0, this.#held.length - held);
  }

  /** Whether the held text begins a line depends on the last character already shown. */
  #lineContext(): string {
    return (this.#sent && this.#sent !== "\n" ? "." : "") + this.#held;
  }

  #release(length: number): string {
    const text = this.#held.slice(0, length);
    this.#held = this.#held.slice(length);
    this.#sent = text.at(-1) ?? this.#sent;
    return text;
  }
}
