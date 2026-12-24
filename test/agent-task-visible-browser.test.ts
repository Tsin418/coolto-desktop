import assert from "node:assert/strict";
import test from "node:test";

import type { AgentTaskDetailView, BrowserState } from
  "../src/desktop/shared/types.js";
import { runAgentTaskAction } from
  "../src/desktop/main/agent-task/agent-task-ipc.js";

const openState: BrowserState = {
  isOpen: true,
  currentUrl: null,
  pageTitle: null,
  isLoading: false,
  canGoBack: false,
  canGoForward: false,
  pageType: "unknown",
  fillStatus: "idle",
};

test("browser AgentTask opens the visible Browser before its run", async () => {
  const calls: string[] = [];
  await runAgentTaskAction(
    "start",
    detail(true),
    async () => {
      calls.push("browser.open");
      return openState;
    },
    async () => { calls.push("agent.start"); },
  );
  assert.deepEqual(calls, ["browser.open", "agent.start"]);
});

test("non-browser AgentTask starts without opening the Browser", async () => {
  const calls: string[] = [];
  await runAgentTaskAction(
    "start",
    detail(false),
    async () => {
      calls.push("browser.open");
      return openState;
    },
    async () => { calls.push("agent.start"); },
  );
  assert.deepEqual(calls, ["agent.start"]);
});

test("browser AgentTask does not start when the visible Browser fails", async () => {
  let started = false;
  await assert.rejects(
    runAgentTaskAction(
      "resume",
      detail(true),
      async () => ({ ...openState, isOpen: false }),
      async () => { started = true; },
    ),
    /内置浏览器没能打开/u,
  );
  assert.equal(started, false);
});

function detail(usesBrowser: boolean): Pick<AgentTaskDetailView, "grant"> {
  return {
    grant: {
      id: "grant-1", expiresAt: "2099-01-01T00:00:00.000Z", revokedAt: null,
      autoStarts: false, usesBrowser,
      review: { goal: "Check mail", does: [], doesNot: [], stops: [], details: [] },
    },
  };
}
