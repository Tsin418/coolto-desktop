import type { Agent, AgentLoopTurnUpdate, AgentMessage, PrepareNextTurnContext } from
  "@earendil-works/pi-agent-core";

/** Returns a shorter transcript, or undefined to keep it as it is. */
export type ShortenTranscript = (
  messages: AgentMessage[],
  signal?: AbortSignal,
) => Promise<AgentMessage[] | undefined>;

/**
 * One request with many tool calls can outgrow the model's window before it is answered.
 * pi asks between two model calls of a run whether to go on with another context; the host
 * decides what that is.
 */
export class RunCompaction {
  #shorten: ShortenTranscript | undefined;

  /** Active until the returned function is called. */
  public bind(shorten: ShortenTranscript): () => void {
    this.#shorten = shorten;
    return () => { this.#shorten = undefined; };
  }

  /** Must not throw: pi would end the run without its closing events. */
  public async nextTurn(
    agent: Agent,
    turn: PrepareNextTurnContext,
    signal?: AbortSignal,
  ): Promise<AgentLoopTurnUpdate | undefined> {
    // After an answer without tool calls the run is over, unless something is queued.
    if (!this.#shorten || signal?.aborted || turn.message.stopReason === "error" ||
      (turn.toolResults.length === 0 && !agent.hasQueuedMessages())) return undefined;
    const messages = await this.#shorten(structuredClone(turn.context.messages), signal)
      .catch(() => undefined);
    if (!messages || signal?.aborted) return undefined;
    // The loop and the agent each keep a list; a retry and the saved chat start from the agent's.
    agent.state.messages = messages;
    return { context: { ...turn.context, messages: [...messages] } };
  }
}
