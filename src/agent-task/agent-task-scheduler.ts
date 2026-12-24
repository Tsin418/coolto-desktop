import type { AgentHarnessServices } from "./agent-harness-services.js";
import type { AgentTaskRunner } from "./agent-task-runner.js";
import type { AgentTaskV1 } from "./task-types.js";

// A wake that fails (changed Profile, browser unavailable, busy runtime) is
// retried with backoff instead of every second: each attempt may focus or
// reopen the visible browser for browser-capable tasks.
const RETRY_BASE_MS = 15_000;
const RETRY_MAX_MS = 15 * 60_000;

/** App-open-only timer wake-up. It emits a generic event and never picks a business step. */
export class AgentTaskScheduler {
  #timer: ReturnType<typeof setInterval> | undefined;
  #quiescing = false;
  #tickChain: Promise<void> = Promise.resolve();
  #ticking = false;
  readonly #failures = new Map<string, { count: number; retryAt: number }>();

  public constructor(
    private readonly services: AgentHarnessServices,
    private readonly runner: AgentTaskRunner,
    private readonly prepareTask: (taskId: string) => Promise<void> = async () => undefined,
    /** The next wake of a task that has nothing for the Agent to do; null when the Agent has to run. */
    private readonly quietCheck: (task: AgentTaskV1, now: number) => Promise<string | null> = async () => null,
  ) {}

  public start(): void {
    if (this.#timer || this.#quiescing) return;
    this.#timer = setInterval(() => {
      // A tick awaits the whole autonomous run; don't pile up stale ticks behind it.
      if (!this.#ticking) void this.tick().catch(() => {});
    }, 1_000);
  }

  public dispose(): void {
    this.#quiescing = true;
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = undefined;
  }

  public async quiesce(): Promise<void> {
    this.dispose();
    await this.#tickChain;
  }

  public async tick(now = Date.now()): Promise<void> {
    if (this.#quiescing) return;
    const next = this.#tickChain.then(() => this.#tickOnce(now));
    this.#tickChain = next.then(() => undefined, () => undefined);
    this.#ticking = true;
    try {
      await next;
    } finally {
      this.#ticking = false;
    }
  }

  async #tickOnce(now: number): Promise<void> {
    if (this.#quiescing) return;
    const listed = await this.services.tasks.list();
    for (const { id } of listed) {
      if (this.#quiescing) return;
      // An earlier task's run may have taken minutes: act on the task as it is now.
      // The runner re-checks the status atomically when it opens the run.
      const task = await this.services.tasks.get(id).catch(() => null);
      if (!task || task.status !== "queued" && task.status !== "waiting") continue;
      if (await this.#expireIfGrantLapsed(task, now)) continue;
      if ((this.#failures.get(task.id)?.retryAt ?? 0) > now) continue;
      if (task.status === "queued") {
        if (await this.#isAutoStartLoop(task.id, now)) {
          await this.#attempt(task.id, now, () => this.runner.start(task.id));
        }
        continue;
      }
      const wakeAfter = task.waiting?.wakeAfter;
      if (!task.waiting) continue;
      if (task.waiting.reason === "timer") {
        const wakeTime = wakeAfter ? Date.parse(wakeAfter) : Number.NaN;
        if (!Number.isFinite(wakeTime) || wakeTime > now) continue;
        const later = await this.quietCheck(task, now);
        if (later) { await this.services.timers.postpone(task.id, wakeAfter!, later); continue; }
        if (this.#quiescing) return;
        await this.services.events.enqueue({
          taskId: task.id, source: "timer", type: "timer.ready",
          trust: "trusted_system", occurredAt: new Date(now).toISOString(),
          dedupeKey: `timer:${task.id}:${wakeAfter}`,
          payloadRef: null, payloadHash: task.goalHash,
        });
      } else if (!await this.#hasWakeEvent(task.id, task.waiting)) continue;
      if (this.#quiescing) return;
      await this.#attempt(task.id, now, () => this.runner.resumeFromEvents(task.id));
    }
  }

  async #attempt(taskId: string, now: number, run: () => Promise<unknown>): Promise<void> {
    try {
      await this.prepareTask(taskId);
      if (this.#quiescing) return;
      await run();
      this.#failures.delete(taskId);
    } catch {
      const count = (this.#failures.get(taskId)?.count ?? 0) + 1;
      const delay = Math.min(RETRY_BASE_MS * 2 ** (count - 1), RETRY_MAX_MS);
      this.#failures.set(taskId, { count, retryAt: now + delay });
    }
  }

  /** startRun refuses a lapsed grant forever, so settle the task instead of retrying. */
  async #expireIfGrantLapsed(task: AgentTaskV1, now: number): Promise<boolean> {
    const active = await this.services.grants.getActive(task.id).catch(() => null);
    const expiresAt = active?.grant ? Date.parse(active.grant.expiresAt) : Number.NaN;
    if (!active?.grant || active.revocation || expiresAt > now) return false;
    await this.runner.expire(task.id).catch(() => undefined);
    this.#failures.delete(task.id);
    return true;
  }

  async #hasWakeEvent(
    taskId: string, { reason, eventTypes }: NonNullable<AgentTaskV1["waiting"]>,
  ): Promise<boolean> {
    const pending = await this.services.events.pending(taskId);
    // The Agent lists accept and reject; a card can also fail or be answered in words.
    return pending.some((event) => eventTypes.length === 0 || eventTypes.includes(event.type) ||
      reason === "approval" && event.source === "approval");
  }

  async #isAutoStartLoop(taskId: string, now: number): Promise<boolean> {
    const active = await this.services.grants.getActive(taskId);
    const kind = active.grant?.jobCriteria.loopKind ?? active.grant?.connectorPolicy?.loopKind;
    const scheduled = active.grant?.connectorPolicy?.autoStartAfter;
    const scheduledAt = typeof scheduled === "string" ? Date.parse(scheduled) : null;
    return !active.revocation &&
      (scheduledAt === null || Number.isFinite(scheduledAt) && scheduledAt <= now) &&
      ["resume_job_apply", "mail_app_schedule", "application_follow_up", "interview_briefing",
        "application_strategy", "risk_deadline_watch"].includes(String(kind));
  }
}
