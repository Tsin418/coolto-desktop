/** Thrown when the host's Stop arrived before the model started for this run. */
export class AgentRunCancelledError extends Error {
  public constructor() {
    super("任务已取消");
    this.name = "AgentRunCancelledError";
  }
}

export function isAgentRunCancelled(error: unknown): error is AgentRunCancelledError {
  return error instanceof AgentRunCancelledError;
}

/** What a Stop makes a run throw: our own refusal, or the platform's AbortError from work it cut off. */
export function isEndedByStop(error: unknown, stop: AbortSignal): boolean {
  return isAgentRunCancelled(error) || (stop.aborted && (error as { name?: unknown } | null)?.name === "AbortError");
}

/**
 * The host run an agent currently serves. The host binds its per-run Stop
 * signal before setup starts, so a Stop during setup refuses the model call and
 * a Stop while pi runs aborts pi through its own abort().
 */
export class AgentRunSignal {
  #signal: AbortSignal | undefined;

  public get signal(): AbortSignal | undefined { return this.#signal; }
  public get aborted(): boolean { return this.#signal?.aborted === true; }

  public throwIfAborted(): void {
    if (this.aborted) throw new AgentRunCancelledError();
  }

  public bind(signal: AbortSignal, onAbort: () => void): () => void {
    this.#signal = signal;
    signal.addEventListener("abort", onAbort);
    return () => {
      signal.removeEventListener("abort", onAbort);
      if (this.#signal === signal) this.#signal = undefined;
    };
  }
}
