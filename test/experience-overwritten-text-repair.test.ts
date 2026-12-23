import assert from "node:assert/strict";
import type { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { asOlderVersion } from "./support/old-version-writes.js";
import { openStore } from "./support/tracker-real-store.js";

const library = "../src/desktop/main/experience-library";
const { ExperienceHistoryService } = await import(`${library}/experience-history-service.js`) as
  typeof import("../src/desktop/main/experience-library/experience-history-service.js");
const { ExperienceProposalService } = await import(`${library}/experience-proposal-service.js`) as
  typeof import("../src/desktop/main/experience-library/experience-proposal-service.js");
const { ExperienceMutationExecutor } = await import(`${library}/experience-mutation-executor.js`) as
  typeof import("../src/desktop/main/experience-library/experience-mutation-executor.js");

/** What linking a material wrote in 0.1.27: an empty text, then the reference. */
const link = (id: string) => `\n\n【材料引用】mat_${id}\n${JSON.stringify({ schema: "material.citation", version: 1, materialId: `mat_${id}` })}`;

const oldWorkspace = (...texts: string[]) => asOlderVersion(async () => {
  const store = await openStore();
  const proposals = new ExperienceProposalService(
    store, new ExperienceMutationExecutor(store, () => undefined));
  const id = proposals.execute((await proposals.prepareCreate({
    category: "work", title: "Acme", content: "placeholder",
  })).id).experience!.id;
  // Written straight to the store, as the old version did: today's rules would not let some of them in.
  for (const content of texts) {
    const entity = store.getEntity("experience", id)!;
    const revisionId = crypto.randomUUID();
    store.enqueue({
      operationId: crypto.randomUUID(), entityType: "experience", entityId: id, action: "update",
      expectedVersion: entity.entityVersion, payload: { revisionId, content, source: "import" },
      localPayload: {
        ...entity.payload, currentRevisionId: revisionId,
        currentRevision: { id: revisionId, experienceId: id, content, source: "import", createdAt: new Date().toISOString() },
      },
    });
  }
  const open = () => ExperienceHistoryService.open(store);
  const text = () => (store.getEntity("experience", id)!.payload.currentRevision as { content: string }).content;
  return { store, id, open, text };
});

test("a text that linking a material overwrote in 0.1.27 comes back above the reference", async () => {
  const { open, text, id } = await oldWorkspace("Cut the error rate by 40%.", link("one"), link("two"));
  const history = open();
  assert.equal(text(), `Cut the error rate by 40%.${link("one")}${link("two")}`);
  const seen = (await history.list({ experienceId: id })).items.map((item) => item.content);
  assert.equal(seen[0], text());
  const once = await oldWorkspace("Cut the error rate by 40%.", link("one"));
  const page = await once.open().list({ experienceId: once.id });
  assert.deepEqual(page.items.map((item) => item.content), [once.text(), "placeholder"], "no empty version in between");
});

test("the repair runs once and leaves later starts alone", async () => {
  const { store, id, open } = await oldWorkspace("Cut the error rate by 40%.", link("one"));
  open();
  const repaired = store.getEntity("experience", id)!;
  open();
  assert.equal(store.getEntity("experience", id)!.localVersion, repaired.localVersion);
});

test("a text the user wrote after the link, and a link on an empty text, stay as they are", async () => {
  const edited = await oldWorkspace("Old text.", link("one"), `New text.${link("one")}`);
  edited.open();
  assert.equal(edited.text(), `New text.${link("one")}`);
  const empty = await oldWorkspace("", link("one"));
  empty.open();
  assert.equal(empty.text(), link("one"));
});

test("an experience whose save problem is still open waits for the user's decision", async () => {
  const { store, id, open, text } = await oldWorkspace("Cut the error rate by 40%.", link("one"));
  const { database } = store as unknown as { database: DatabaseSync };
  // Only an older version can have left a refused change.
  const mark = (status: string) => database.prepare("UPDATE sync_entities SET sync_status = ? WHERE entity_id = ?").run(status, id);
  mark("conflict");
  open();
  assert.equal(store.getEntity("experience", id)!.syncStatus, "conflict", "a write would close the problem without asking");
  assert.equal(text(), link("one"));
  mark("clean");
  open();
  assert.equal(text(), `Cut the error rate by 40%.${link("one")}`, "once it is decided, the next start repairs the text");
});
