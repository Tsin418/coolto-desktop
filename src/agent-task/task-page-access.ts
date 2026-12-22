import type { DelegationPolicyInput } from "./delegation-policy.js";
import type { PolicyDecisionV1 } from "./grant-types.js";

/** What the card promises: the permission ends after five minutes without use. */
const IDLE_MS = 5 * 60_000;
/** Everything that changes a page. Submitting has its own confirmation. */
const PAGE_SCOPES = new Set(["browser.write", "browser.download"]);

export interface PageTarget { tabId: string | null; origin: string | null }
interface PageAccess extends PageTarget { runId: string | null; expiresAt: number }

/**
 * Page permission the user gave one task through its write-access card. It covers one tab on one
 * site for the first run that uses it. Kept in memory only, so nothing outlives the app.
 */
export class TaskPageAccess {
  readonly #asked = new Map<string, PageTarget & { taskId: string }>();
  readonly #allowed = new Map<string, PageAccess>();
  readonly #refused = new Map<string, Set<string>>();

  public asked(requestId: string, taskId: string, target: PageTarget): void {
    this.#asked.set(requestId, { taskId, ...target });
  }

  /** `none`: the card is gone without a decision about the page. */
  public decided(requestId: string, decision: "accepted" | "rejected" | "none"): void {
    const asked = this.#asked.get(requestId);
    this.#asked.delete(requestId);
    if (!asked?.origin) return;
    const { taskId, tabId, origin } = asked;
    if (decision === "accepted") {
      this.#allowed.set(taskId, { tabId, origin, runId: null, expiresAt: Date.now() + IDLE_MS });
    } else if (decision === "rejected") {
      this.#refused.set(taskId, (this.#refused.get(taskId) ?? new Set()).add(origin));
    }
  }

  public wasRefused(taskId: string, origin: string): boolean {
    return this.#refused.get(taskId)?.has(origin) ?? false;
  }

  /** The user pressed 继续: a "no" given before no longer ends the matter. */
  public mayAskAgain(taskId: string): void { this.#refused.delete(taskId); }

  public covers(taskId: string, runId: string, target: PageTarget, now = Date.now()): boolean {
    const access = this.#allowed.get(taskId);
    if (!access || !target.tabId || now >= access.expiresAt ||
        access.tabId !== target.tabId || access.origin !== target.origin ||
        access.runId !== null && access.runId !== runId) return false;
    access.runId = runId;
    access.expiresAt = now + IDLE_MS;
    return true;
  }

  /** Turns an allowed page change into a refusal when no card covers this tab and site. */
  public constrain(
    decision: PolicyDecisionV1, policy: DelegationPolicyInput, tabId: string | null,
  ): PolicyDecisionV1 {
    if (decision.decision !== "allow" ||
        !policy.metadata.requiredScopes.some((scope) => PAGE_SCOPES.has(scope)) ||
        this.covers(policy.taskId, policy.runId, { tabId, origin: policy.targetOrigin })) return decision;
    return { ...decision, decision: "block", reasonCode: "page_access_required" };
  }
}
