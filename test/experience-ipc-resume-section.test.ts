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
  parseExperienceCreate,
  parseExperienceUpdate,
} from "../src/desktop/main/experience-library/experience-ipc-validation.js";
import {
  draftFromExperience,
  emptyExperienceDraft,
  patchForExperienceKind,
  toExperienceCreateInput,
  toExperienceUpdateInput,
} from "../src/desktop/renderer/src/experiences/experience-form.js";

// Real LocalSyncStore (SQLite + codec) with only the Electron surface stubbed.
const userData = await mkdtemp(join(tmpdir(), "coolto-experience-ipc-section-"));
(globalThis as Record<string, unknown>).__experienceIpcSectionElectron = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
};
const stubUrl = `data:text/javascript,${encodeURIComponent(
  "const s = globalThis.__experienceIpcSectionElectron; export const app = s.app; export const safeStorage = s.safeStorage; export default s;",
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
const { registerExperienceIpc } = await import(
  "../src/desktop/main/experience-library/experience-ipc.js"
);

after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

type Handler = (event: unknown, value: unknown) => Promise<unknown>;

async function wire() {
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
  // Electron IPC uses structured clone; null-valued keys survive it.
  const invoke = (channel: string, value: unknown) =>
    handlers.get(channel)!({}, deserialize(serialize(value)));
  const apply = async (channel: string, value: unknown) => {
    const proposal = await invoke(channel, value) as ExperienceWriteProposal;
    await invoke("experiences:execute-proposal", proposal.id);
    return await invoke("experiences:get", proposal.experienceId) as ExperienceDetail;
  };
  return { store, invoke, apply };
}

test("a UI-shaped update passes IPC validation and persists the section fields", async () => {
  const { store, apply } = await wire();
  const created = await apply("experiences:prepare-create", toExperienceCreateInput({
    ...emptyExperienceDraft(), title: "Engineer", content: "Built sync",
  }));
  const draft = { ...draftFromExperience(created), ...patchForExperienceKind("skills") };
  const updated = await apply("experiences:prepare-update", {
    experienceId: created.id, changes: toExperienceUpdateInput(draft),
  });
  assert.equal(updated.category, "other");
  assert.equal(updated.resumeSectionKey, "skills");
  assert.equal(updated.resumeSectionLabel, "专业技能");
  // Moving the Experience into a section is metadata, not a body revision.
  assert.equal(updated.currentRevisionId, created.currentRevisionId);
  store.close();
});

test("creating a 专业技能 Experience through IPC persists the section fields", async () => {
  const { store, apply } = await wire();
  const created = await apply("experiences:prepare-create", toExperienceCreateInput({
    ...emptyExperienceDraft(), ...patchForExperienceKind("skills"),
    title: "专业技能", content: "TypeScript, Go",
  }));
  assert.equal(created.category, "other");
  assert.equal(created.resumeSectionKey, "skills");
  assert.equal(created.resumeSectionLabel, "专业技能");
  store.close();
});

test("Experience IPC validates section fields with the resume section contract", () => {
  assert.deepEqual(parseExperienceUpdate({
    experienceId: "exp-1",
    changes: { resumeSectionKey: null, resumeSectionLabel: null },
  }).changes, { resumeSectionKey: null, resumeSectionLabel: null });
  assert.throws(
    () => parseExperienceUpdate({ experienceId: "exp-1", changes: { resumeSectionKey: "Skills Section" } }),
    /kebab-case/,
  );
  assert.throws(
    () => parseExperienceUpdate({ experienceId: "exp-1", changes: { resumeSectionKey: 3 } }),
    /resumeSectionKey 必须是字符串/,
  );
  assert.throws(
    () => parseExperienceCreate({
      category: "work", title: "Engineer", content: "Built sync",
      resumeSectionKey: "skills", resumeSectionLabel: "专业技能",
    }),
    /核心 category 不能附带自定义 section/,
  );
  assert.throws(
    () => parseExperienceCreate({
      category: "other", title: "专业技能", content: "Go", resumeSectionKey: "skills",
    }),
    /必须同时提供 key 和 label/,
  );
});
