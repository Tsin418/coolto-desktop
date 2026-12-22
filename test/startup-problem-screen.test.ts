import assert from "node:assert/strict";
import test, { mock } from "node:test";

import { deferred, mountComposable } from "./support/renderer-mount.js";

// The page asks why the data does not open instead of showing an empty workspace.
let check: () => Promise<{ problem: string | null }> = async () => ({ problem: null });
let accept: () => Promise<unknown> = async () => accepted;
let consent = "accepted";
const accepted = { available: true, consent: { status: "accepted" } };
(globalThis as any).window = {
  coolto: {
    auth: { getCurrentUser: async () => ({ id: "u", email: "local@coolto.invalid" }), logout: async () => undefined },
    privacy: {
      getState: async () => ({ available: true, consent: { status: consent } }),
      getDeletionState: async () => ({ status: "idle" }),
      accept: () => accept(), decline: async () => ({}),
      onDeletionStateChange: () => () => undefined, onStateChange: () => () => undefined,
    },
    data: { recovery: { check: () => check() } },
  },
};
const modulePath = "../src/desktop/renderer/src/chat/use-chat-auth.js";
const { useChatAuth } = await import(modulePath) as any;

function mount(open: () => Promise<void> = async () => undefined) {
  const calls = { opened: 0, left: 0 };
  const { result } = mountComposable<any>(() => useChatAuth(
    async () => { calls.opened += 1; await open(); }, () => { calls.left += 1; }, async () => undefined));
  return { auth: result, calls };
}
test.beforeEach(() => { check = async () => ({ problem: null }); accept = async () => accepted; consent = "accepted"; });

test("data that opens leads straight into the workspace", async () => {
  const { auth, calls } = mount();
  await auth.restore();
  assert.deepEqual([auth.startupProblem.value, calls.opened, auth.booting.value], [undefined, 1, false]);
  assert.ok(auth.user.value);
});

test("data that does not open never shows a workspace, and trying again can open it", async () => {
  const { auth, calls } = mount();
  check = async () => ({ problem: "key" });
  await auth.restore();
  assert.deepEqual([auth.startupProblem.value, calls.opened, auth.user.value], ["key", 0, undefined]);
  check = async () => ({ problem: null });
  await auth.restore();
  assert.deepEqual([auth.startupProblem.value, calls.opened], [undefined, 1]);
  assert.ok(auth.user.value);
});

test("a workspace whose lists fail to load is not shown empty", async () => {
  const { auth } = mount(async () => { throw new Error("list failed"); });
  await auth.restore();
  assert.deepEqual([auth.startupProblem.value, auth.user.value], ["unknown", undefined]);
});

test("a start that takes long says so and still goes on by itself", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const { auth } = mount();
    const waiting = deferred<{ problem: null }>();
    check = () => waiting.promise;
    const started = auth.restore();
    mock.timers.tick(20_000);
    assert.equal(auth.startupProblem.value, "slow");
    waiting.resolve({ problem: null });
    await started;
    assert.equal(auth.startupProblem.value, undefined);
    assert.ok(auth.user.value);
  } finally { mock.timers.reset(); }
});

test("before consent nothing is opened; a failure while accepting is explained", async () => {
  const { auth, calls } = mount();
  consent = "required";
  await auth.restore();
  assert.deepEqual([auth.startupProblem.value, calls.opened], [undefined, 0]);
  accept = async () => { throw new Error("disk"); };
  check = async () => ({ problem: "disk_full" });
  await auth.acceptPrivacy();
  assert.equal(auth.startupProblem.value, "disk_full");
});
