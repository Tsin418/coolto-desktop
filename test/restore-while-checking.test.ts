import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import test from "node:test";

import { API, closeWorkspaces, exportWorkspace, openWorkspace, PASSPHRASE } from "./support/data-restore-workspace.js";

const { app, dialog } = await import("electron");
const { registerDataRestoreIpc } = await import("../src/desktop/main/" + "privacy/data-restore-ipc.js");
const { JobSearchService } = await import("../src/desktop/main/" + "job-search/job-search-service.js");
const { ElectronSearchStateStore } = await import("../src/desktop/main/" + "job-search/electron-search-state-store.js");
const { UserServicesResolver } = await import("../src/desktop/main/" + "user-services.js");
test.after(closeWorkspaces);

const anything: never = new Proxy(function noop() {} as never, {
  get: (_target, key) => key === "then" ? undefined : anything, apply: () => anything,
} as ProxyHandler<never>);
const kept = (name: string) => ({ id: `greenhouse/${name}`, provider: "greenhouse", sourceKey: name, company: name, followedAt: "2026-12-02T02:00:00.000Z" });

/** The real resolver around these services, so "open" and "stopped" mean what they mean in the app. */
function resolverOf(services: object) {
  const resolver = new (UserServicesResolver as unknown as new (...input: unknown[]) => any)(
    anything, anything, anything, anything, anything, anything, anything);
  Object.assign(resolver, { services });
  resolver.get = async () => services;
  resolver.clear = async () => { resolver.services = undefined; };
  return resolver;
}

/** A check of one followed company that answers only when the test says so. */
async function checking(space: Awaited<ReturnType<typeof openWorkspace>>, owner: object, resolver: any) {
  await space.followedCompanies.addAll([kept("here")]);
  let answer!: () => void;
  let asked!: () => void;
  const reading = new Promise<void>((resolve) => { asked = resolve; });
  const service = new JobSearchService({
    store: new ElectronSearchStateStore(API, space.ownerId), library: { listJds: async () => ({ items: [] }) },
    search: anything, fetcher: anything,
    boards: { read: () => new Promise((resolve) => { asked(); answer = () => resolve({ jobs: [], total: 0, company: null, partial: false }); }) },
    isOpen: () => resolver.isOpen(owner), onChanged: () => undefined,
  });
  const done = service.check();
  await reading;
  return { service, done, answer: () => answer() };
}

test("a check of followed companies that ends during a restore does not overwrite what was restored", async () => {
  const source = await openWorkspace();
  await source.followedCompanies.addAll([kept("restored")]);
  await source.followedCompanies.addSettings({ lastQuery: null, companyFilter: { keyword: "", city: "" }, watch: false, dismissed: ["a/1"], viewed: [] });
  const file = join(app.getPath("userData"), `${randomUUID()}.json`);
  await exportWorkspace(source, file);

  const space = await openWorkspace();
  const owner = {
    ownerId: space.ownerId, apiBaseUrl: API, agent: { isRunning: false, quiesce: async () => undefined },
    agentTaskScheduler: anything, agentTasks: anything, reminderScheduler: anything,
    // The check answers after the restore wrote, and before the services are replaced.
    onboarding: { skip: async () => { check.answer(); await check.done; } }, applyDrafts: space.applyDrafts, deliveryResumeFiles: space.deliveryFiles,
    agentHarness: { answers: space.answers },
    material: { ipc: { repository: space.materials }, host: { restorePackage: space.targets.material.restorePackage } },
  };
  const resolver = resolverOf(owner);
  const check: Awaited<ReturnType<typeof checking>> = await checking(space, owner, resolver);

  const handlers = new Map<string, (event: unknown, value?: unknown) => any>();
  Object.assign(dialog, { showOpenDialog: async () => ({ canceled: false, filePaths: [file] }) });
  registerDataRestoreIpc({ handle: (name: string, run: never) => handlers.set(name, run) } as never, {
    window: {} as never, services: resolver as never, clearLocal: {} as never,
    workspace: { apiBaseUrl: API, open: async () => undefined, requireStore: () => space.syncStore } as never,
  });
  const { restoreId } = await handlers.get("data:restore:choose")!({});
  await handlers.get("data:restore:open")!({}, { restoreId, passphrase: PASSPHRASE });
  await handlers.get("data:restore:apply")!({}, restoreId);

  assert.deepEqual((await space.followedCompanies.all()).map(({ sourceKey }: any) => sourceKey).sort(), ["here", "restored"]);
  assert.deepEqual((await space.followedCompanies.settings()).dismissed, ["a/1"]);
});

test("stopping for a clear waits for the result that is being written, and nothing is written after it", async () => {
  const space = await openWorkspace();
  const owner = {
    agent: { quiesce: async () => undefined }, agentTaskScheduler: anything, agentTasks: anything, reminderScheduler: anything,
  };
  const resolver = resolverOf(owner);
  const check = await checking(space, owner, resolver);
  const store = new ElectronSearchStateStore(API, space.ownerId);
  let written = false;
  void store.write({ version: 1, lastQuery: null, companyFilter: { keyword: "", city: "" }, watch: true, companies: [], dismissed: [], viewed: [] })
    .then(() => { written = true; });
  await resolver.quiesce();
  assert.equal(written, true);
  check.answer();
  await check.done;
  assert.deepEqual(await space.followedCompanies.all(), []);
});
