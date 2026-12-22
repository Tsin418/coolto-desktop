import assert from "node:assert/strict";
import test, { mock } from "node:test";

import { deferred, mountComposable } from "./support/renderer-mount.js";

// The page asks why the data does not open instead of showing an empty workspace.
let check: () => Promise<{ problem: string | null }> = async () => ({ problem: null });
(globalThis as any).window = {
  coolto: {
    data: { recovery: { check: () => check() } },
  },
};
const modulePath = "../src/desktop/renderer/src/app/use-workspace-start.js";
const { useWorkspaceStart } = await import(modulePath) as any;

function mount(open: () => Promise<void> = async () => undefined) {
  const calls = { opened: 0, left: 0 };
  const { result } = mountComposable<any>(() => useWorkspaceStart(
    async () => { calls.opened += 1; await open(); }, () => { calls.left += 1; }));
  return { start: result, calls };
}
test.beforeEach(() => { check = async () => ({ problem: null }); });

test("data that opens leads straight into the workspace", async () => {
  const { start, calls } = mount();
  await start.restore();
  assert.deepEqual([start.startupProblem.value, calls.opened, start.booting.value], [undefined, 1, false]);
  assert.ok(start.workspaceOpen.value);
});

test("data that does not open never shows a workspace, and trying again can open it", async () => {
  const { start, calls } = mount();
  check = async () => ({ problem: "key" });
  await start.restore();
  assert.deepEqual([start.startupProblem.value, calls.opened, start.workspaceOpen.value], ["key", 0, false]);
  check = async () => ({ problem: null });
  await start.restore();
  assert.deepEqual([start.startupProblem.value, calls.opened], [undefined, 1]);
  assert.ok(start.workspaceOpen.value);
});

test("a workspace whose lists fail to load is not shown empty", async () => {
  const { start } = mount(async () => { throw new Error("list failed"); });
  await start.restore();
  assert.deepEqual([start.startupProblem.value, start.workspaceOpen.value], ["unknown", false]);
});

test("a start that takes long says so and still goes on by itself", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const { start } = mount();
    const waiting = deferred<{ problem: null }>();
    check = () => waiting.promise;
    const started = start.restore();
    mock.timers.tick(20_000);
    assert.equal(start.startupProblem.value, "slow");
    waiting.resolve({ problem: null });
    await started;
    assert.equal(start.startupProblem.value, undefined);
    assert.ok(start.workspaceOpen.value);
  } finally { mock.timers.reset(); }
});
