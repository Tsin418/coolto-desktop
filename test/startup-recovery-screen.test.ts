import assert from "node:assert/strict";
import test from "node:test";

import { loadComponent, mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

registerSfc(["StartupRecoveryScreen"]);

// Without an export the only way on used to delete the data, although it may open again on the
// computer or account it belongs to.
const LABEL = "保留旧数据，重新开始";

async function screen(problem: string, setAside: () => Promise<void> = async () => undefined) {
  const component = await loadComponent("StartupRecoveryScreen");
  let retries = 0;
  const view = mountSfc(component, {
    api: { data: { recovery: { setAside, clear: async () => undefined, openFolder: async () => undefined } }, window: {} },
    problem, busy: false, onRetry: () => { retries += 1; },
  });
  await settle();
  const button = () => view.root.find((node) => node.tag === "button" && node.text.trim() === LABEL)[0];
  return { view, button, retries: () => retries };
}

test("data that does not open can be kept aside, and the app then opens an empty workspace", async () => {
  let moved = 0;
  const { button, retries, view } = await screen("key", async () => { moved += 1; });
  assert.match(view.root.text, /unreadable-data，不会删除/u);
  await button()!.props.onClick();
  await settle();
  assert.deepEqual([moved, retries()], [1, 1]);
});

test("when the data cannot be moved, the screen says so and stays", async () => {
  const { button, retries, view } = await screen("database", async () => { throw new Error("文件被占用"); });
  await button()!.props.onClick();
  await settle();
  assert.equal(retries(), 0);
  assert.match(view.root.text, /文件被占用|没能移开/u);
});

test("data that is fine and only out of reach is not offered to be moved", async () => {
  for (const problem of ["secure_storage", "busy", "disk_full", "no_access", "slow"]) {
    assert.equal((await screen(problem)).button(), undefined, problem);
  }
});
