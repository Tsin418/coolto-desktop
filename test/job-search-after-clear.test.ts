import assert from "node:assert/strict";
import { access, rm } from "node:fs/promises";
import { join } from "node:path";
import test, { after } from "node:test";

import { removeHarnessUserData } from "./support/desktop-agent-runtime-harness.js";

const { app } = await import("electron");
const { localScopeKey } = await import("../src/privacy/local-scope.js");
const { registerJobSearchIpc } = await import("../src/desktop/main/job-search/job-search-ipc.js");
const { UserServicesResolver } = await import("../src/desktop/main/user-services.js");
after(removeHarnessUserData);

const API = "local://desktop";

// A check of the followed companies goes on for a while. The clear has already removed their file by then.
test("a check that ends after the data was cleared does not bring the followed companies back", async () => {
  const anything: never = new Proxy(function noop() {} as never, {
    get: (_target, key) => key === "then" ? undefined : anything, apply: () => anything,
  } as ProxyHandler<never>);
  const owner = { ownerId: "owner-a", apiBaseUrl: API, jds: { listJds: async () => ({ items: [], nextCursor: null }) },
    agentTaskScheduler: anything, agentTasks: anything, reminderScheduler: anything, agent: anything };
  const resolver = new (UserServicesResolver as unknown as new (...input: unknown[]) => InstanceType<typeof UserServicesResolver>)(
    anything, anything, anything, anything, anything, anything, anything);
  Object.assign(resolver, { services: owner });
  resolver.get = async () => owner as never;
  const handlers = new Map<string, (event: unknown, value: unknown) => Promise<unknown>>();
  registerJobSearchIpc({ handle: (name: string, listener: never) => handlers.set(name, listener) } as never,
    { once: () => undefined, isDestroyed: () => true } as never, resolver);
  const folder = join(app.getPath("userData"), "job-search", localScopeKey(API, "owner-a"));
  const stored = () => access(join(folder, "state.coolto")).then(() => true, () => false);

  await handlers.get("job-search:set-watch")!({}, false);
  assert.equal(await stored(), true);
  await resolver.quiesce();
  await rm(folder, { recursive: true, force: true });
  await handlers.get("job-search:set-watch")!({}, true);
  assert.equal(await stored(), false);
});
