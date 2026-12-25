import assert from "node:assert/strict";
import test from "node:test";

import "./support/browser-electron-stub.js";
import type { ClickTargetHint } from "../src/desktop/main/browser/browser-click-guards.js";

const { BrowserFillLog } = await import("../src/desktop/main/browser/browser-fill-log.js");
const { BrowserPageClick } = await import("../src/desktop/main/browser/browser-page-click.js");

function setup(change: Partial<ClickTargetHint>) {
  const hint: ClickTargetHint = {
    tagName: "BUTTON", type: "button", typeAttribute: "button", role: null, ariaLabel: "", text: "下一步", value: "", name: "", id: "",
    testId: "", title: "", href: "", className: "", download: false, inForm: false, ...change,
  };
  const state = { loading: false, pressed: 0, left: 0 };
  const contents = {
    isDestroyed: () => false, getURL: () => "https://hr.example/apply", isLoadingMainFrame: () => state.loading,
    executeJavaScript: async (script: string) => {
      if (script.includes("inForm:")) return hint;
      if (script.includes("target.click()")) {
        state.pressed += 1;
        // The page starts to load a moment after the click, as with `location.href = …`.
        setTimeout(() => { state.loading = true; }, 20);
        setTimeout(() => { state.loading = false; }, 400);
      }
      return { ok: true };
    },
  };
  const context = { tabId: "tab", origin: "https://hr.example", webContents: contents } as never;
  const log = new BrowserFillLog();
  const clicks = new BrowserPageClick({ resolve: () => context }, { around: async (_c: unknown, _t: unknown, _f: unknown, click: () => Promise<void>) => { await click(); return null; } } as never,
    log, { onNextLeft: () => { state.left += 1; } });
  return { state, log, click: () => clicks.click(context, "next") };
}

test("after next is pressed the page that follows is there before anything is read", async () => {
  const { state, click } = setup({ steps: ["第 1 步，共 3 步"] });
  await click();
  assert.deepEqual([state.pressed, state.loading], [1, false]);
  const other = setup({ text: "展开更多" });
  const started = Date.now();
  await other.click();
  assert.ok(Date.now() - started < 200, "other buttons are not waited for");
});

test("a next button that is left to the user is waited for, unless answers still have to be checked", async () => {
  const { state, log, click } = setup({});
  await assert.rejects(click(), /没有写明后面还有步骤/u);
  assert.deepEqual([state.pressed, state.left], [0, 1]);
  log.record("a", { elementType: "input", label: "姓名", valueBefore: "", valueAfter: "x" }, "tab", "https://hr.example/apply");
  await assert.rejects(click());
  assert.equal(state.left, 1);
  const send = setup({ text: "提交申请" });
  await assert.rejects(send.click());
  assert.equal(send.state.left, 0);
});
