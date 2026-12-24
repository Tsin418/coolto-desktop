import type { AgentHarnessServices } from "../agent-task/agent-harness-services.js";
import { canonicalHash } from "../agent-task/canonical-hash.js";
import type { JsonValue } from "../agent-task/json-types.js";
import type {
  ExternalSignalKind,
  ExternalSignalV1,
  InboxIncrementalAdapter,
  InboxMessagePayloadV1,
  MailConnectionRegistry,
} from "./inbox-signal-types.js";
import { explainMailReadError } from "./mail-read-errors.js";
import { mailSecurityFlags } from "./mail-security.js";
import { textWithQuote } from "./mail-update-evidence.js";
import type { BrowserAgentController } from "../browser/agent-control-types.js";
import { InboxMailEvents, type InboxEventSummary } from "./inbox-mail-events.js";
import { requireInboxTaskAccess } from "./inbox-task-access.js";
import { clearlyUnrelated, trackedCompanies, type TrackedCompanies } from "./unrelated-mail.js";
import { captureWebmailMessage, type WebmailCaptureInput } from "./webmail-capture.js";
import {
  assertMailDirectionAllowed, nextMailPollAt, requireSelectedMailConnection,
} from "./mail-direction-policy.js";

export interface InboxApplicationReader extends Partial<TrackedCompanies> {
  getApplication(id: string): Promise<{ id: string }>;
}

export class InboxSignalController {
  readonly #adapters: Map<string, InboxIncrementalAdapter>;
  readonly #events: InboxMailEvents;

  public constructor(
    private readonly conversationId: string,
    private readonly harness: AgentHarnessServices,
    private readonly connections: MailConnectionRegistry,
    adapters: InboxIncrementalAdapter[],
    private readonly applications: InboxApplicationReader,
    private readonly browser?: BrowserAgentController,
    private readonly sitePolicyAllows?: (
      origin: string | null,
      toolName: string,
    ) => boolean,
  ) {
    this.#adapters = new Map(adapters.map((adapter) => [adapter.provider, adapter]));
    this.#events = new InboxMailEvents(harness);
  }

  public async listConnections() {
    const connections = await this.connections.list?.() ?? [];
    return connections.map(({ id, provider, accountEmail }) => ({
      id, provider, accountEmail,
    }));
  }

  public async nextPollAt(now = Date.now()): Promise<string> {
    const active = await requireInboxTaskAccess(
      this.conversationId, this.harness, "mail.read",
    );
    const policy = active.grant.connectorPolicy;
    return nextMailPollAt(policy, now, await this.#hasMorePages(active.task.id, policy?.mailConnectionIds));
  }

  async #hasMorePages(taskId: string, selected: unknown): Promise<boolean> {
    if (!Array.isArray(selected)) return false;
    for (const { id, provider } of await this.connections.list?.() ?? []) {
      if (!selected.includes(id)) continue;
      const cursor = await this.harness.signals.cursor(taskId, provider, id);
      if (cursor && this.#adapters.get(provider)?.hasMore?.(cursor)) return true;
    }
    return false;
  }

  public async captureBrowser(input: WebmailCaptureInput): Promise<InboxEventSummary> {
    const active = await requireInboxTaskAccess(
      this.conversationId, this.harness, "mail.read",
    );
    if (active.grant.connectorPolicy?.browserWebmail !== true) {
      throw new Error("DelegationGrant 未授权 Browser Webmail");
    }
    assertMailDirectionAllowed(active.grant.connectorPolicy, input.direction);
    if (!this.browser) throw new Error("浏览器 Webmail Source 不可用");
    const observation = await this.browser.snapshot(false);
    const url = observation.tab.url ? new URL(observation.tab.url) : null;
    if (!url || !["http:", "https:"].includes(url.protocol) ||
        !matchesAllowedDomain(url.hostname, active.grant.allowedDomains)) {
      throw new Error("当前 Webmail 页面不在授权 domain");
    }
    if (!this.sitePolicyAllows?.(url.origin, "capture_browser_mail_event")) {
      throw new Error("当前 Webmail Site Policy 尚未通过或不允许 capture");
    }
    const { message, dedupeKey } = captureWebmailMessage(input, url, observation.page.text);
    return this.#events.ingest(active.task, message, dedupeKey);
  }

  /** New mail of the connection, then earlier mail that still has to be classified. */
  public async fetch(input: {
    connectionId: string;
    maxResults?: number;
  }): Promise<InboxEventSummary[]> {
    const active = await requireInboxTaskAccess(
      this.conversationId, this.harness, "mail.read",
    );
    const connection = await this.connections.get(input.connectionId);
    requireSelectedMailConnection(active.grant.connectorPolicy, connection.id);
    assertMailDirectionAllowed(active.grant.connectorPolicy, "received");
    const adapter = this.#adapters.get(connection.provider);
    if (!adapter) throw new Error(`邮箱 Provider 尚未支持：${connection.provider}`);
    if (!this.harness.evidence) throw new Error("加密 Connector evidence store 不可用");
    const maxResults = input.maxResults ?? 25;
    if (!Number.isInteger(maxResults) || maxResults < 1 || maxResults > 50) {
      throw new Error("maxResults 必须是 1–50 整数");
    }
    const cursor = await this.harness.signals.cursor(
      active.task.id, connection.provider, connection.id,
    );
    const page = await adapter.fetch({ connection, cursor, maxResults }).catch((error: unknown) => {
      throw explainMailReadError(
        connection.provider, error, nextMailPollAt(active.grant.connectorPolicy),
      );
    });
    const summaries: InboxEventSummary[] = [];
    const companies = this.applications.listApplications ? await trackedCompanies(this.applications as TrackedCompanies) : [];
    for (const message of page.messages) {
      if (clearlyUnrelated(message, companies)) continue;
      const securedMessage: InboxMessagePayloadV1 = {
        ...message,
        securityFlags: mailSecurityFlags(`${message.subject}\n${message.bodyText}`),
      };
      const dedupeKey = `mail:${connection.provider}:${connection.id}:${message.sourceMessageId}`;
      summaries.push(await this.#events.ingest(active.task, securedMessage, dedupeKey));
    }
    await this.harness.signals.saveCursor({
      taskId: active.task.id, provider: connection.provider,
      connectionId: connection.id, cursor: page.cursor,
      updatedAt: new Date().toISOString(),
    });
    const seen = new Set(summaries.map((summary) => summary.eventId));
    const leftovers = await this.#events.unclassified(active.task.id);
    // A sync that started over delivers earlier mail again; the Agent need not read it twice.
    const done = new Set((await this.harness.signals.list(active.task.id)).map(({ eventId }) => eventId));
    return [
      ...summaries.map((summary) => done.has(summary.eventId)
        ? { ...summary, alreadyClassified: true as const } : summary),
      ...leftovers.filter((summary) => !seen.has(summary.eventId)),
    ];
  }

  public async readEvent(eventId: string): Promise<InboxMessagePayloadV1> {
    const active = await requireInboxTaskAccess(
      this.conversationId, this.harness, "mail.read",
    );
    return (await this.#events.read(active.task.id, eventId)).message;
  }

  public async record(input: {
    eventId: string; kind: ExternalSignalKind; confidence: number;
    applicationId?: string | null; rationale: string; evidenceQuotes: string[];
  }): Promise<ExternalSignalV1> {
    const active = await requireInboxTaskAccess(
      this.conversationId, this.harness, "mail.classify",
    );
    await requireInboxTaskAccess(this.conversationId, this.harness, "mail.read");
    const { eventId, message } = await this.#events.read(active.task.id, input.eventId);
    const applicationId = input.applicationId ?? null;
    if (applicationId) await this.applications.getApplication(applicationId);
    assertEvidenceQuotes(message, input.evidenceQuotes);
    return this.harness.signals.record({
      taskId: active.task.id, eventId,
      provider: message.provider, connectionId: message.connectionId,
      sourceMessageId: message.sourceMessageId,
      sourceMessageHash: canonicalHash(message as unknown as JsonValue),
      direction: message.direction,
      sender: message.sender, subject: message.subject,
      receivedAt: message.receivedAt, kind: input.kind,
      confidence: input.confidence, applicationId,
      rationale: input.rationale, evidenceQuotes: input.evidenceQuotes,
      securityFlags: message.securityFlags ?? [],
    });
  }

  public async list(): Promise<ExternalSignalV1[]> {
    const active = await requireInboxTaskAccess(
      this.conversationId, this.harness, "mail.read",
    );
    await this.#events.unclassified(active.task.id); // releases mail that can no longer be classified
    return this.harness.signals.list(active.task.id);
  }
}

function assertEvidenceQuotes(message: InboxMessagePayloadV1, quotes: string[]): void {
  const source = `${message.sender}\n${message.subject}\n${message.bodyText}`;
  if (quotes.some((quote) => !textWithQuote([source], quote))) {
    throw new Error("ExternalSignal evidence quote 必须逐字来自当前邮件");
  }
}

function matchesAllowedDomain(host: string, domains: string[]): boolean {
  const normalized = host.toLowerCase();
  return domains.some((domain) => normalized === domain || normalized.endsWith(`.${domain}`));
}
