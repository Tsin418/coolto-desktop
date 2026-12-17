import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

import { MAX_ACTIVE_EXPERIENCES, countLiveAssets } from "../src/desktop/main/asset-capacity.js";

// Real LocalSyncStore (SQLite + codec) with only the Electron surface stubbed.
const userData = await mkdtemp(join(tmpdir(), "coolto-experience-capacity-"));
(globalThis as Record<string, unknown>).__experienceCapacityElectron = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
};
const stubUrl = `data:text/javascript,${encodeURIComponent(
  "const s = globalThis.__experienceCapacityElectron; export const app = s.app; export const safeStorage = s.safeStorage; export default s;",
)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { LocalSyncStore } = await import("../src/desktop/main/sync/local-sync-store.js");
const { ExperienceProposalService } = await import(
  "../src/desktop/main/experience-library/experience-proposal-service.js"
);
const { ExperienceMutationExecutor } = await import(
  "../src/desktop/main/experience-library/experience-mutation-executor.js"
);

after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

const FULL = /经历已达上限 200/u;

async function seeded(active: number) {
  const store = await LocalSyncStore.open(
    "local://desktop", `user-${Math.random().toString(16).slice(2)}`,
  );
  const proposals = new ExperienceProposalService(
    store, new ExperienceMutationExecutor(store, () => undefined), async () => undefined,
  );
  const create = async (title: string) => {
    const proposal = await proposals.prepareCreate({ category: "work", title, content: "body" });
    return proposals.execute(proposal.id).experience!.id;
  };
  const ids: string[] = [];
  for (let i = 0; i < active; i += 1) ids.push(await create(`E${i}`));
  const live = () => countLiveAssets(store.listEntities("experience"));
  return { store, proposals, ids, create, live };
}

test("restoring an archived experience cannot push active experiences past the cap", async () => {
  const { store, proposals, ids, create, live } = await seeded(MAX_ACTIVE_EXPERIENCES);
  const archive = await proposals.prepareArchive(ids[0]!);
  proposals.execute(archive.id);
  await create("refill");
  assert.equal(live(), MAX_ACTIVE_EXPERIENCES);
  await assert.rejects(async () => {
    const restore = await proposals.prepareRestore(ids[0]!);
    proposals.execute(restore.id);
  }, FULL);
  assert.equal(live(), MAX_ACTIVE_EXPERIENCES);
  store.close();
});

test("a restore prepared below the cap is refused once the cap is reached", async () => {
  const { store, proposals, ids, create, live } = await seeded(MAX_ACTIVE_EXPERIENCES);
  const archive = await proposals.prepareArchive(ids[0]!);
  proposals.execute(archive.id);
  const restore = await proposals.prepareRestore(ids[0]!);
  await create("refill");
  assert.throws(() => proposals.execute(restore.id), FULL);
  assert.equal(live(), MAX_ACTIVE_EXPERIENCES);
  store.close();
});

test("create proposals prepared at 199 cannot all be confirmed past the cap", async () => {
  const { store, proposals, live } = await seeded(MAX_ACTIVE_EXPERIENCES - 1);
  const first = await proposals.prepareCreate({ category: "work", title: "A", content: "a" });
  const second = await proposals.prepareCreate({ category: "work", title: "B", content: "b" });
  proposals.execute(first.id);
  assert.throws(() => proposals.execute(second.id), FULL);
  assert.equal(live(), MAX_ACTIVE_EXPERIENCES);
  const third = await proposals.prepareCreate({ category: "work", title: "C", content: "c" })
    .catch((error: unknown) => error);
  assert.match(String(third), FULL);
  store.close();
});

test("a batch of creates is refused as a whole when it would exceed the cap", async () => {
  const { store, proposals, live } = await seeded(MAX_ACTIVE_EXPERIENCES - 1);
  const first = await proposals.prepareCreate({ category: "work", title: "A", content: "a" });
  const second = await proposals.prepareCreate({ category: "work", title: "B", content: "b" });
  assert.throws(() => proposals.executeMany([first.id, second.id]), FULL);
  assert.equal(live(), MAX_ACTIVE_EXPERIENCES - 1);
  // Each proposal stays available, so the one that still fits can be confirmed.
  proposals.execute(first.id);
  assert.equal(live(), MAX_ACTIVE_EXPERIENCES);
  store.close();
});

test("edits and archives at the cap still go through", async () => {
  const { store, proposals, ids, live } = await seeded(MAX_ACTIVE_EXPERIENCES);
  const edit = await proposals.prepareUpdate(ids[1]!, { tags: ["x"] });
  proposals.execute(edit.id);
  const archive = await proposals.prepareArchive(ids[2]!);
  proposals.execute(archive.id);
  assert.equal(live(), MAX_ACTIVE_EXPERIENCES - 1);
  store.close();
});
