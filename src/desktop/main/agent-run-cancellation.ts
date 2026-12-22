import { AgentRunCancelledError } from "../../agent/agent-run-signal.js";

/**
 * Per-run Stop tokens, opened when a prompt IPC call arrives. A Stop pressed
 * while that run is still preparing (context load, profile refresh, compaction,
 * draft load) aborts its token, so the cancel cannot be lost before the model
 * starts. Quiesce waits until every opened run has settled.
 */
export class AgentRunCancellation {
  readonly #open = new Map<AbortController, string>();
  readonly #idleWaiters: Array<() => void> = [];

  public open(conversationId: string): AbortController {
    const run = new AbortController();
    this.#open.set(run, conversationId);
    return run;
  }

  public isOpen(conversationId: string): boolean {
    return [...this.#open.values()].includes(conversationId);
  }

  public close(run: AbortController): void {
    this.#open.delete(run);
    if (this.#open.size > 0) return;
    for (const resolve of this.#idleWaiters.splice(0)) resolve();
  }

  public cancelAll(except: readonly string[] = []): void {
    this.cancel([...this.#open.values()].filter((id) => !except.includes(id)));
  }

  public cancel(conversationIds: readonly string[]): void {
    for (const [run, id] of this.#open) {
      if (conversationIds.includes(id)) run.abort(new AgentRunCancelledError());
    }
  }

  public waitForIdle(): Promise<void> {
    if (this.#open.size === 0) return Promise.resolve();
    return new Promise((resolve) => this.#idleWaiters.push(resolve));
  }
}
