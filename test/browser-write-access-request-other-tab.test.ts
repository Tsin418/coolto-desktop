import assert from "node:assert/strict";
import test from "node:test";

import "./support/browser-electron-stub.js";

const { BrowserPageOperatorImpl } = await import("../src/desktop/main/browser/browser-page-operator.js");
const { BrowserWriteAccessGate } = await import("../src/desktop/main/browser/browser-write-access-gate.js");
const { createRequestWriteAccessTool } = await import("../src/tools/browser/request-write-access.js");
const { createBrowserWriteAccessExecutor } = await import("../src/browser/browser-write-access-executor.js");

function harness() {
  let active = { tabId: "tab-a", origin: "https://a.example", webContents: {} };
  const gate = new BrowserWriteAccessGate();
  const operator = new BrowserPageOperatorImpl(
    gate, { resolve: () => active as never }, { start: async () => undefined },
    { onGranted() {}, onRevoked() {} }, { pick: async () => [] },
  );
  const payloads: unknown[] = [];
  const tool = createRequestWriteAccessTool(operator, {
    request: async (_draft: unknown, payload: unknown) => {
      payloads.push(payload);
      return { id: `approval-${payloads.length}` };
    },
  } as never);
  return {
    gate, operator, payloads,
    executor: createBrowserWriteAccessExecutor(operator),
    request: async () => (await tool.execute("call", { reason: "填写投递表单" } as never)).details as Record<string, unknown>,
    switchTo(tabId: string, origin: string) { active = { tabId, origin, webContents: {} }; },
  };
}

test("access approved for another tab is not reported as granted; a new card names this site", async () => {
  const h = harness();
  h.operator.grantWriteAccess("approved for a.example");
  assert.deepEqual(await h.request(), { alreadyGranted: true });
  h.switchTo("tab-b", "https://b.example");
  const result = await h.request();
  assert.equal(result.alreadyGranted, undefined);
  assert.equal(result.approvalRequestId, "approval-1");
  assert.deepEqual(h.payloads, [{ reason: "填写投递表单", tabId: "tab-b", origin: "https://b.example" }]);
  assert.equal(h.operator.checkWriteAccess().ok, false, "asking grants nothing");
  await h.executor.execute({ request: {} as never, payload: h.payloads[0] });
  assert.equal(h.operator.checkWriteAccess().ok, true);
  h.switchTo("tab-a", "https://a.example");
  assert.equal(h.operator.checkWriteAccess().ok, false, "the grant moved; it does not cover both tabs");
});

test("a request during the page review waits for the user instead of raising another card", async () => {
  const h = harness();
  h.operator.grantWriteAccess("approved");
  h.gate.setReviewing(true);
  await assert.rejects(h.request(), /审核/u);
  assert.deepEqual(h.payloads, []);
});

test("showing the card ends the run: another model request would only repeat what the card says", async () => {
  const h = harness();
  const tool = createRequestWriteAccessTool(h.operator, { request: async () => ({ id: "approval" }) } as never);
  assert.equal((await tool.execute("call", { reason: "填写投递表单" } as never) as { terminate?: boolean }).terminate, true);
  h.operator.grantWriteAccess("approved");
  assert.equal((await tool.execute("call", { reason: "填写投递表单" } as never) as { terminate?: boolean }).terminate, undefined);
});
