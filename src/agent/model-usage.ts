import type { AssistantMessageEventStream } from "@earendil-works/pi-ai";

/** Counts of one model request. Never any of its content. */
export interface ModelUsage {
  at: number;
  /** Host and port of the service. */
  server: string;
  model: string;
  /** The whole prompt, the part read from the service's cache included. */
  input: number;
  output: number;
  cacheRead: number;
  /** `unreported`: the service answered without saying what it used. */
  outcome: "counted" | "unreported" | "failed";
}

let listener: ((usage: ModelUsage) => void) | undefined;

export function onModelUsage(next: ((usage: ModelUsage) => void) | undefined): void {
  listener = next;
}

/** Every request of the app goes through here, whoever asked: chat, summaries, drafts, the connection test. */
export function reportModelUsage(
  stream: AssistantMessageEventStream,
  request: { sent: boolean },
  model: { baseUrl: string; id: string },
): void {
  if (!listener) return;
  void stream.result().then((message) => {
    // Refused before it left, such as with a full window: nothing was asked.
    if (!request.sent) return;
    const { input, output, cacheRead, cacheWrite } = message.usage;
    const prompt = input + cacheRead + cacheWrite;
    listener?.({
      at: Date.now(), server: hostOf(model.baseUrl), model: model.id, input: prompt, output, cacheRead,
      outcome: prompt + output > 0 ? "counted" : message.stopReason === "error" ? "failed" : "unreported",
    });
  }).catch(() => undefined);
}

function hostOf(baseUrl: string): string {
  return URL.canParse(baseUrl) ? new URL(baseUrl).host : baseUrl;
}
