import assert from "node:assert/strict";
import test from "node:test";

import { loadComponent, mountSfc, registerSfc, settle, type FakeNode } from "./support/tracker-sfc.js";

registerSfc(["ClearLocalData", "ClearBrowserData"]);

// One button asks and clears. Holding Enter on it for half a second cleared everything:
// the browser repeats the click, and there is no undo.
for (const [name, label] of [["ClearLocalData", "清除本机数据"], ["ClearBrowserData", "清除浏览器数据"]] as const) {
  test(`${name}: a held Enter key or a double click never confirms by itself`, async (t) => {
    let cleared = 0;
    const view = mountSfc(await loadComponent(name), {
      clear: async () => { cleared += 1; return name === "ClearLocalData" ? { status: "blocked" } : "blocked"; },
    });
    t.after(() => view.unmount());
    const button = (text: string): FakeNode =>
      view.root.byTag("button").find((node) => node.text.includes(text)) ?? assert.fail(`no button ${text}`);

    button(label).props.onClick({ detail: 0 });
    await settle();
    assert.equal(button("取消").focused, 1, "the next Enter cancels");
    button("取消").props.onClick({ detail: 0 });
    await settle();

    button(label).props.onClick({ detail: 1 });
    await settle();
    button("再次确认清除").props.onClick({ detail: 2 });
    await settle();
    assert.equal(cleared, 0, "the second half of a double click");
    button("再次确认清除").props.onClick({ detail: 1 });
    await settle();
    assert.equal(cleared, 1);
  });
}
