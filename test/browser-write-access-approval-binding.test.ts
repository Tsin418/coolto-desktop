import assert from "node:assert/strict";
import test from "node:test";

import "./support/browser-electron-stub.js";

const { BrowserPageOperatorImpl } = await import("../src/desktop/main/browser/browser-page-operator.js");
const { BrowserWriteAccessGate } = await import("../src/desktop/main/browser/browser-write-access-gate.js");
const { createRequestWriteAccessTool } = await import("../src/tools/browser/request-write-access.js");
const { createBrowserWriteAccessExecutor } = await import("../src/browser/browser-write-access-executor.js");

// A write-access approval card applies only to the tab and site it was requested on.
interface Captured { draft: { preview: { summary: Array<{ label: string; value: string }> } }; payload: unknown }

function harness() {
  let active = { tabId: "tab-jobs", origin: "https://jobs.example", webContents: {} };
  const gate = new BrowserWriteAccessGate();
  const operator = new BrowserPageOperatorImpl(
    gate, { resolve: () => active as never }, { start: async () => undefined },
    { onGranted() {}, onRevoked() {} }, { pick: async () => [] },
  );
  let captured: Captured | undefined;
  const approvals = {
    request: async (draft: never, payload: unknown) => {
      captured = { draft, payload };
      return { id: "approval-1" };
    },
  };
  const tool = createRequestWriteAccessTool(operator, approvals as never);
  const executor = createBrowserWriteAccessExecutor(operator);
  const accept = () => executor.execute({ request: {} as never, payload: captured!.payload });
  return {
    gate, operator, accept,
    request: () => tool.execute("call-1", { reason: "填写投递表单的联系方式" } as never),
    captured: () => captured!,
    switchTo(tabId: string, origin: string) { active = { tabId, origin, webContents: {} }; },
  };
}

test("the approval payload and card record the requesting tab and site", async () => {
  const h = harness();
  await h.request();
  assert.deepEqual(h.captured().payload, {
    reason: "填写投递表单的联系方式", tabId: "tab-jobs", origin: "https://jobs.example",
  });
  assert.ok(h.captured().draft.preview.summary.some((row) =>
    row.label === "哪个网站" && row.value === "https://jobs.example"));
});

test("accepting after the active tab changed refuses without granting", async () => {
  const h = harness();
  await h.request();
  h.switchTo("tab-other", "https://account.other.example");
  await assert.rejects(h.accept(), /不是申请写权限时的页面.*https:\/\/jobs\.example/u);
  assert.equal(h.gate.snapshot().granted, false);
  assert.equal(h.operator.checkWriteAccess().ok, false);
  h.switchTo("tab-jobs", "https://jobs.example");
  assert.equal(h.operator.checkWriteAccess().ok, false, "no grant was left behind for the original tab");
});

test("accepting after the same tab navigated to another site refuses", async () => {
  const h = harness();
  await h.request();
  h.switchTo("tab-jobs", "https://login.other.example");
  await assert.rejects(h.accept(), /request_write_access/u);
  assert.equal(h.gate.snapshot().granted, false);
});

test("accepting on the requested tab and site grants as before", async () => {
  const h = harness();
  await h.request();
  await h.accept();
  assert.deepEqual(
    { granted: h.gate.snapshot().granted, tabId: h.gate.snapshot().tabId, origin: h.gate.snapshot().origin },
    { granted: true, tabId: "tab-jobs", origin: "https://jobs.example" },
  );
  assert.equal(h.operator.checkWriteAccess().ok, true);
});
