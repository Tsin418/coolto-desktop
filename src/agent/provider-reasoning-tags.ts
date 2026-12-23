import type { AssistantMessage } from "@earendil-works/pi-ai";

const TAGS: ReadonlyArray<readonly [open: string, close: string]> = [
  ["<think>", "</think>"], ["<thinking>", "</thinking>"], ["<thought>", "</thought>"],
  ["<reasoning>", "</reasoning>"], ["◁think▷", "◁/think▷"],
];
const CLOSE = "</think>";
/** Alone on its line: the end of reasoning, not a tag the answer talks about. */
const LONE_CLOSE = /(?:^|\n)[ \t]*<\/think>[ \t]*(?:\n|$)/u;

export interface SplitText { reasoning: string; text: string }

/**
 * Separates reasoning that a service leaves in the text, between tags at its beginning. With
 * `opened` the reply starts inside: some chat templates end the prompt with the opening tag.
 * Until the closing tag comes that is a guess, so the text is held back, not thrown away.
 */
export class ReasoningTags {
  #state: "start" | "inside" | "guess" | "text";
  #held = "";
  #close = CLOSE;
  #afterBlock = false;

  public constructor(opened = false) {
    this.#state = opened ? "guess" : "start";
  }

  /** Set by `end` when a reply expected to start inside reasoning had no closing tag. */
  public guessedWrong = false;

  public push(added: string): SplitText {
    const out: SplitText = { reasoning: "", text: "" };
    if (this.#state === "text") return { reasoning: "", text: added };
    this.#held += added;
    while (this.#step(out));
    return out;
  }

  public end(): SplitText {
    const held = this.#held;
    this.#held = "";
    if (this.#state === "inside") return { reasoning: held, text: "" };
    this.guessedWrong = this.#state === "guess" && held.trim() !== "";
    return { reasoning: "", text: this.#afterBlock ? held.trimStart() : held };
  }

  #step(out: SplitText): boolean {
    if (this.#state === "inside" || this.#state === "guess") {
      const at = this.#held.indexOf(this.#close);
      if (at >= 0) {
        out.reasoning += this.#held.slice(0, at);
        this.#held = this.#held.slice(at + this.#close.length);
        this.#state = "start";
        this.#afterBlock = true;
        return true;
      }
      if (this.#state === "inside") {
        const kept = this.#held.length - openEnd(this.#held, [this.#close]);
        out.reasoning += this.#held.slice(0, kept);
        this.#held = this.#held.slice(kept);
      }
      return false;
    }
    const text = this.#held.trimStart();
    const tag = TAGS.find(([open]) => text.startsWith(open));
    if (tag) {
      this.#held = text.slice(tag[0].length);
      this.#close = tag[1];
      this.#state = "inside";
      return true;
    }
    if (!text || TAGS.some(([open]) => open.startsWith(text))) return false;
    out.text += this.#afterBlock ? text : this.#held;
    this.#held = "";
    this.#state = "text";
    return false;
  }
}

/** Length of the end of `text` that could be the beginning of one of `words`. */
export function openEnd(text: string, words: readonly string[]): number {
  const longest = Math.max(...words.map((word) => word.length)) - 1;
  for (let length = Math.min(longest, text.length); length > 0; length -= 1) {
    const end = text.slice(-length);
    if (words.some((word) => word.startsWith(end))) return length;
  }
  return 0;
}

export function endsUnopenedReasoning(text: string): boolean {
  return LONE_CLOSE.test(text) && !text.includes("<think>");
}

/** The first such reply of a model was streamed as text; the saved answer starts after the tag. */
export function withoutUnopenedReasoning(message: AssistantMessage): AssistantMessage {
  const at = message.content.findIndex((part) => part.type === "text" && endsUnopenedReasoning(part.text));
  const part = message.content[at];
  if (part?.type !== "text") return message;
  const end = LONE_CLOSE.exec(part.text)!;
  const reasoning = part.text.slice(0, end.index).trim();
  const answer = part.text.slice(end.index + end[0].length).trimStart();
  return { ...message, content: [...message.content.slice(0, at),
    ...(reasoning ? [{ type: "thinking" as const, thinking: reasoning, thinkingSignature: "reasoning_content" }] : []),
    ...(answer ? [{ ...part, text: answer }] : []), ...message.content.slice(at + 1)] };
}
