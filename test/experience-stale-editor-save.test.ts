import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deserialize, serialize } from "node:v8";
import test, { after } from "node:test";

import type { ExperienceDetail } from "../src/api/types.js";
import type { ExperienceWriteProposal } from "../src/experience/maintenance-types.js";
import {
  cloneExperienceDraft,
  draftFromExperience,
  toExperienceEditChanges,
} from "../src/desktop/renderer/src/experiences/experience-form.js";

// Real LocalSyncStore (SQLite + codec) with only the Electron surface stubbed.
const userData = await mkdtemp(join(tmpdir(), "coolto-experience-stale-editor-"));
(globalThis as Record<string, unknown>).__experienceStaleEditorElectron = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
};
const stubUrl = `data:text/javascript,${encodeURIComponent(
  "const s = globalThis.__experienceStaleEditorElectron; export const app = s.app; export const safeStorage = s.safeStorage; export default s;",
)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { LocalSyncStore } = await import("../src/desktop/main/sync/local-sync-store.js");
const { ExperienceSyncStore } = await import(
  "../src/desktop/main/experience-library/experience-sync-store.js"
);
const { ExperienceProposalService } = await import(
  "../src/desktop/main/experience-library/experience-proposal-service.js"
);
const { ExperienceMutationExecutor } = await import(
  "../src/desktop/main/experience-library/experience-mutation-executor.js"
);
const { LocalExperienceMaterialCommitter } = await import(
  "../src/desktop/main/experience-library/experience-material-committer.js"
);
const { registerExperienceIpc } = await import(
  "../src/desktop/main/experience-library/experience-ipc.js"
);

after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

const CHANGED = /经历已变化，请重新检查后再确认/u;
type Handler = (event: unknown, value: unknown) => Promise<unknown>;

async function wire(content: string) {
  const store = await LocalSyncStore.open(
    "local://desktop", `user-${Math.random().toString(16).slice(2)}`,
  );
  const ready = async () => undefined;
  const experiences = new ExperienceSyncStore(store, () => undefined, ready);
  const proposals = new ExperienceProposalService(
    store, new ExperienceMutationExecutor(store, () => undefined), ready,
  );
  const handlers = new Map<string, Handler>();
  registerExperienceIpc(
    { handle: (channel: string, fn: Handler) => handlers.set(channel, fn) } as never,
    async () => experiences, async () => proposals, async () => ({}) as never,
  );
  // Electron IPC uses structured clone.
  const invoke = (channel: string, value: unknown) =>
    handlers.get(channel)!({}, deserialize(serialize(value)));
  const created = proposals.execute((await proposals.prepareCreate({
    category: "work", title: "Acme", content,
  })).id).experience!;
  const read = () => invoke("experiences:get", created.id) as Promise<ExperienceDetail>;
  return { store, experiences, proposals, invoke, read, id: created.id };
}

/** What the editor's 检查修改 button sends for a draft edited from `loaded`. */
function editRequest(loaded: ExperienceDetail, edit: (draft: ReturnType<typeof draftFromExperience>) => void) {
  const draft = cloneExperienceDraft(draftFromExperience(loaded));
  edit(draft);
  return { experienceId: loaded.id, changes: toExperienceEditChanges(loaded, draft) };
}

test("a stale editor save after a body change is rejected and keeps the newer body", async () => {
  const { store, experiences, proposals, invoke, read, id } = await wire("Original body");
  const loaded = await read(); // 1. the user opens the editor
  await new LocalExperienceMaterialCommitter(experiences, proposals).commit({
    target: { kind: "existing", experienceId: id }, sourceHash: "h1", sourceLabel: "report.pdf",
    capturedAt: new Date().toISOString(), numberCount: 1, criticalOutputCount: 0,
    sections: [{ label: "第 1 部分", text: "Cut latency 40%" }],
  }); // 2. the agent deposits material into the same Experience
  await assert.rejects( // 3. the user changes only the title and asks to review
    invoke("experiences:prepare-update", editRequest(loaded, (draft) => { draft.title = "Acme Inc"; })),
    CHANGED,
  );
  const final = await read();
  assert.equal(final.title, "Acme");
  assert.match(final.currentRevision?.content ?? "", /Cut latency 40%/u);
  // Re-opening the editor on the newer Experience saves normally.
  const reopened = editRequest(final, (draft) => { draft.title = "Acme Inc"; });
  const proposal = await invoke("experiences:prepare-update", reopened) as ExperienceWriteProposal;
  await invoke("experiences:execute-proposal", proposal.id);
  const saved = await read();
  assert.equal(saved.title, "Acme Inc");
  assert.equal(saved.currentRevision?.content, final.currentRevision?.content);
  store.close();
});

test("prepareUpdate rejects a stale base; callers without a base work as before", async () => {
  const { store, proposals, read, id } = await wire("Original body");
  const loaded = await read();
  proposals.execute((await proposals.prepareUpdate(id, { content: "Newer body" })).id);
  const base = { revisionId: loaded.currentRevisionId, updatedAt: loaded.updatedAt };
  await assert.rejects(proposals.prepareUpdate(id, { title: "Stale", base }), CHANGED);
  proposals.execute((await proposals.prepareUpdate(id, { title: "Agent title" })).id);
  const final = await read();
  assert.equal(final.title, "Agent title");
  assert.equal(final.currentRevision?.content, "Newer body");
  store.close();
});

test("a fresh editor save of only the title creates no revision", async () => {
  // Stored bodies can carry whitespace the form trims; resending it would fork a revision.
  const { store, invoke, read } = await wire("Built sync\n\n");
  const loaded = await read();
  const request = editRequest(loaded, (draft) => { draft.title = "Acme Inc"; });
  assert.deepEqual(Object.keys(request.changes).sort(), ["base", "title"]);
  const proposal = await invoke("experiences:prepare-update", request) as ExperienceWriteProposal;
  await invoke("experiences:execute-proposal", proposal.id);
  const saved = await read();
  assert.equal(saved.title, "Acme Inc");
  assert.equal(saved.currentRevisionId, loaded.currentRevisionId);
  assert.equal(saved.currentRevision?.content, "Built sync\n\n");
  store.close();
});
