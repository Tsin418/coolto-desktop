import assert from "node:assert/strict";
import test from "node:test";

import "./support/browser-electron-stub.js";

const { BrowserPageOperatorImpl } = await import("../src/desktop/main/browser/browser-page-operator.js");
const { BrowserWriteAccessGate } = await import("../src/desktop/main/browser/browser-write-access-gate.js");
const { createBrowserClickElementTool } = await import("../src/tools/browser/browser-click-element.js");

// A target=_blank link opens a background tab (popups never take over the active one), so the
// agent has to be told about it or it reads the unchanged page and clicks again.
function harness(onClick: (tabs: string[]) => void) {
  const tabs = ["tab-jobs"];
  const contents = {
    isDestroyed: () => false,
    executeJavaScript: async (script: string) => {
      if (script.includes("inForm:")) {
        return { tagName: "A", type: null, typeAttribute: null, role: null, ariaLabel: "", text: "Backend Engineer",
          value: "", name: "", id: "", testId: "", title: "", href: "https://jobs.example/1", className: "", download: false, inForm: false, leaves: true };
      }
      if (script.includes("autocomplete: attr(")) return null;
      if (script.includes("target.click()")) onClick(tabs);
      return { ok: true };
    },
  };
  const operator = new BrowserPageOperatorImpl(
    new BrowserWriteAccessGate(),
    {
      resolve: () => ({ tabId: "tab-jobs", origin: "https://jobs.example", webContents: contents }) as never,
      openTabIds: () => [...tabs],
    },
    { start: async () => undefined }, { onGranted() {}, onRevoked() {} }, { pick: async () => [] },
  );
  operator.grantWriteAccess("user approved");
  const tool = createBrowserClickElementTool(operator);
  return async () => {
    const result = await tool.execute("call", { fillId: "job-1" } as never);
    return { text: (result.content[0] as { text: string }).text, details: result.details };
  };
}

test("a click that opens a new tab names the tab and how to switch to it", async () => {
  const click = harness((tabs) => { tabs.push("tab-detail"); });
  const { text, details } = await click();
  assert.match(text, /后台/u);
  assert.match(text, /browser_select_tab/u);
  assert.match(text, /tab-detail/u);
  assert.deepEqual(details, { fillId: "job-1", openedTabIds: ["tab-detail"] });
});

test("an ordinary click reports no new tab", async () => {
  const { text, details } = await harness(() => undefined)();
  assert.doesNotMatch(text, /标签页/u);
  assert.deepEqual(details, { fillId: "job-1", openedTabIds: [] });
});
