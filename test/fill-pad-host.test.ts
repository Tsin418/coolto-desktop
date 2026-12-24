import assert from "node:assert/strict";
import test, { after } from "node:test";

import { removeHarnessUserData } from "./support/desktop-agent-runtime-harness.js";

const { UserServicesResolver } = await import("../src/desktop/main/user-services.js");
const { registerApplyIpc } = await import("../src/desktop/main/apply/apply-ipc.js");
const signal = await import("../src/desktop/main/fill-pad/fill-pad-signal.js");
after(removeHarnessUserData);

// Clearing, restoring a backup and moving damaged data aside all go through these two.
test("whatever puts the user's data away takes the fill window with it", async () => {
  const anything: never = new Proxy(function noop() {} as never, {
    get: (_target, key) => key === "then" ? undefined : anything, apply: () => anything,
  } as ProxyHandler<never>);
  const services = new (UserServicesResolver as unknown as new (...input: unknown[]) => InstanceType<typeof UserServicesResolver>)(
    anything, anything, anything, anything, anything, anything, anything);
  let closes = 0;
  signal.setFillPadHandle({ changed: () => undefined, close: () => { closes += 1; } });
  const quiet = services.quiesce();
  assert.equal(closes, 1, "before anything else, not after the work that is waited for");
  await quiet;
  const cleared = services.clear("account_changed");
  assert.equal(closes, 2);
  await cleared.catch(() => undefined);
  signal.setFillPadHandle(undefined);
});

test("a letter or a resume saved in the apply panel is read again by the fill window, once it is saved", async () => {
  const handlers = new Map<string, (event: unknown, value: unknown) => Promise<unknown>>();
  const steps: string[] = [];
  const services = {
    jds: { savedJobIds: () => undefined, getJd: async (id: string) => { if (id === "gone") throw new Error("gone"); return {}; } },
    applyDrafts: { change: async () => { steps.push("saved"); } },
  };
  registerApplyIpc({ handle: (channel: string, handler: never) => handlers.set(channel, handler) } as never,
    async () => services as never, {} as never, () => steps.push("told"));
  await handlers.get("apply:save-message")!({}, { jdId: "jd-1", way: "web", message: null });
  await handlers.get("apply:save-choice")!({}, { jdId: "jd-1", way: "web" });
  assert.deepEqual(steps, ["saved", "told", "saved", "told"]);
  await assert.rejects(handlers.get("apply:save-choice")!({}, { jdId: "gone", way: "web" }));
  assert.equal(steps.length, 4);
});
