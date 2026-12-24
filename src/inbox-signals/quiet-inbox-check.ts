import type { AgentHarnessServices } from "../agent-task/agent-harness-services.js";
import type { AgentTaskV1 } from "../agent-task/task-types.js";
import { InboxMailEvents } from "./inbox-mail-events.js";
import type { InboxIncrementalAdapter, MailConnectionRegistry } from "./inbox-signal-types.js";
import { assertMailDirectionAllowed, nextMailPollAt } from "./mail-direction-policy.js";
import { clearlyUnrelated, trackedCompanies, type TrackedCompanies } from "./unrelated-mail.js";

const PAGE = 25;

/**
 * The part of a regular inbox check that needs no model: whether there is new mail to read at all.
 * It reads the connected mailboxes from where the last check stopped.
 */
export class QuietInboxCheck {
  readonly #adapters: Map<string, InboxIncrementalAdapter>;

  public constructor(
    private readonly harness: AgentHarnessServices,
    private readonly connections: MailConnectionRegistry,
    adapters: InboxIncrementalAdapter[],
    private readonly applications: TrackedCompanies,
  ) {
    this.#adapters = new Map(adapters.map((adapter) => [adapter.provider, adapter]));
  }

  /** The time of the next check when this one is done; null when the Agent has something to do. */
  public async nextWake(task: AgentTaskV1, now = Date.now()): Promise<string | null> {
    // What went wrong is for the Agent's run to explain to the user.
    return this.#check(task.id, now).catch(() => null);
  }

  async #check(taskId: string, now: number): Promise<string | null> {
    const { grant, revocation } = await this.harness.grants.getActive(taskId);
    const policy = grant?.connectorPolicy;
    const selected = policy?.mailConnectionIds;
    if (!grant || !policy || revocation || !grant.allowedActions.includes("mail.read")) return null;
    if ((grant.jobCriteria.loopKind ?? policy.loopKind) !== "mail_app_schedule") return null;
    // Only the Agent can read a mail that is open in the browser.
    if (policy.browserWebmail === true || !Array.isArray(selected) || selected.length === 0) return null;
    assertMailDirectionAllowed(policy, "received");
    if ((await this.harness.events.pending(taskId)).length > 0) return null;
    if ((await new InboxMailEvents(this.harness).unclassified(taskId)).length > 0) return null;
    const companies = await trackedCompanies(this.applications);
    let morePages = false;
    for (const id of selected) {
      const connection = await this.connections.get(String(id));
      const adapter = this.#adapters.get(connection.provider);
      const cursor = await this.harness.signals.cursor(taskId, connection.provider, connection.id);
      if (!adapter || !cursor) return null;
      const page = await adapter.fetch({ connection, cursor, maxResults: PAGE });
      if (page.messages.some((message) => !clearlyUnrelated(message, companies))) return null;
      await this.harness.signals.saveCursor({
        taskId, provider: connection.provider, connectionId: connection.id,
        cursor: page.cursor, updatedAt: new Date(now).toISOString(),
      });
      morePages ||= adapter.hasMore?.(page.cursor) === true;
    }
    return nextMailPollAt(policy, now, morePages);
  }
}
