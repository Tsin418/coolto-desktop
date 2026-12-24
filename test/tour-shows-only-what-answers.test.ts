import assert from "node:assert/strict";
import test from "node:test";

import { loadComponent, registerSfc } from "./support/tracker-sfc.js";
import { mountSfc } from "./support/tracker-sfc.js";

registerSfc(["JobRepositoryJdActions"]);

async function labels(noApply: boolean): Promise<string> {
  const view = mountSfc(await loadComponent("JobRepositoryJdActions"), { archived: false, noApply });
  const text = view.root.byTag("button").map((button: { text: string }) => button.text.trim()).join(" ");
  view.unmount();
  return text;
}

test("the job of the tour offers only the step the tour answers", async () => {
  assert.equal(await labels(true), "准备岗位简历");
  assert.match(await labels(false), /去投递.*匹配经历/u);
});
