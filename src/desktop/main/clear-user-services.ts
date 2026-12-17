import type { BrowserPageOperator } from "../../browser/types.js";
import type { BrowserAgentStatusBridge } from "./browser/browser-agent-status-bridge.js";
import type { UserServices } from "./user-services-contract.js";
import { isAgentHarnessStateUnreadable } from "../../agent-task/agent-harness-state-unreadable.js";
import { quiesceUserAgentWork } from "./quiesce-user-agent-work.js";

export async function clearUserServices(input: {
  current: UserServices | undefined;
  reason: "window_closed" | "account_changed";
  browser: BrowserPageOperator;
  status: BrowserAgentStatusBridge;
}): Promise<void> {
  input.browser.revokeWriteAccess(input.reason);
  input.status.clear();
  const current = input.current;
  if (!current) return;
  await quiesceUserAgentWork(current);
  await current.material?.host.close().catch(() => undefined);
  current.selectedFiles.clear();
  await current.deliveryResumeFiles.clearStaging().catch(() => undefined);
  await current.onboardingBrowser?.cleanup().catch(() => undefined);
  if (input.reason !== "account_changed") return;
  // A damaged state file was never loaded: it holds no grant this session could use.
  const tasks = await current.agentHarness.tasks.list().catch((error: unknown) => {
    if (isAgentHarnessStateUnreadable(error)) return [];
    throw error;
  });
  for (const task of tasks) {
    const active = await current.agentHarness.grants.getActive(task.id);
    if (active.grant && !active.revocation &&
        !["completed", "partially_completed", "canceled", "expired"].includes(task.status)) {
      await current.agentHarness.grants.revoke(task.id, "account_changed");
    }
  }
}
