import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";

import { deferred, mountComposable, settle } from "./support/renderer-mount.js";

// The renderer reads window.coolto when desktop-api is first imported.
let syncListener: (() => void) | undefined;
let searchGate: ReturnType<typeof deferred<void>> | undefined;
let searches = 0;
const item = (id: string) => ({
  id, title: id, category: "work", tags: [], status: "active",
  startDate: "2024-01", endDate: "present", updatedAt: "2026-01-01T00:00:00.000Z",
  syncStatus: "clean", deletedAt: null,
});
(globalThis as any).window = {
  addEventListener() {}, removeEventListener() {},
  coolto: {
    auth: {
      onSyncCompleted: (listener: () => void) => { syncListener = listener; return () => undefined; },
    },
    window: { onQuitBlocked: () => () => undefined },
    experiences: {
      search: async () => {
        searches += 1;
        if (searchGate) await searchGate.promise;
        return { items: [item("e1"), item("e2")] };
      },
      get: async (id: string) => ({ ...item(id), currentRevision: { content: "body" }, currentRevisionId: "r1" }),
    },
  },
};

interface Ref<T> { value: T }
interface LibraryController {
  page: {
    catalog: Ref<unknown[]>;
    loading: Ref<boolean>;
    selectedId: Ref<string | undefined>;
    selected: Ref<{ id: string } | undefined>;
    select(experienceId: string): Promise<void>;
  };
  maintenance: {
    dirty: Ref<boolean>;
    editorMode: Ref<string | undefined>;
    unsaved: { asking: Ref<string | undefined>; answer(choice: "stay", submit: () => Promise<boolean>): Promise<void> };
    discardEditor(): void;
  };
  editExperience(): void;
  refresh(): Promise<void>;
}
// Renderer modules use bundler resolution; a non-literal specifier keeps them
// out of the Node tsc program while tsx still loads the real composable.
const controllerModule = "../src/desktop/renderer/src/experiences/use-experience-library-controller.js";
const { useExperienceLibraryController } = (await import(controllerModule)) as {
  useExperienceLibraryController(
    importFocus: () => undefined,
    onClearImportFocus: () => void,
  ): LibraryController;
};

async function openEditor() {
  const { result: controller } = mountComposable(() =>
    useExperienceLibraryController(() => undefined, () => undefined));
  await settle(); await settle();
  await controller.page.select("e2");
  controller.editExperience();
  controller.maintenance.dirty.value = true; // the user typed into the editor
  return controller;
}

beforeEach(() => {
  searchGate = undefined;
  searches = 0;
});

test("a sync after any local write waits until the open editor closes", async () => {
  const { page, maintenance } = await openEditor();
  const before = searches;
  syncListener!();
  await settle();
  assert.equal(searches, before, "reloading under an open editor resets the page around it");
  assert.equal(maintenance.editorMode.value, "edit");
  assert.equal(page.selectedId.value, "e2");
  assert.equal(page.catalog.value.length, 2);

  maintenance.discardEditor();
  await settle(); await settle();
  assert.equal(searches, before + 1, "the held reload must run once the editor is closed");
  assert.equal(page.selectedId.value, "e2");
});

test("a reload keeps the list and the selection on screen until new results arrive", async () => {
  const { page, maintenance } = await openEditor();
  maintenance.discardEditor();
  await settle();
  searchGate = deferred<void>();
  syncListener!();
  await settle();
  assert.equal(page.loading.value, true);
  assert.equal(page.catalog.value.length, 2);
  assert.equal(page.selectedId.value, "e2");
  assert.equal(page.selected.value?.id, "e2");
  searchGate.resolve();
  await settle(); await settle();
  assert.equal(page.loading.value, false);
  assert.equal(page.selectedId.value, "e2");
  assert.equal(page.selected.value?.id, "e2");
});

test("the header refresh asks before leaving an editor with unsaved changes", async () => {
  const controller = await openEditor();
  const before = searches;
  const refreshing = controller.refresh();
  await settle();
  assert.equal(controller.maintenance.unsaved.asking.value, "leave");
  assert.equal(searches, before, "refreshing reloads the page and drops the unsaved edit without asking");

  void controller.maintenance.unsaved.answer("stay", async () => false);
  await refreshing;
  assert.equal(searches, before);
  assert.equal(controller.maintenance.editorMode.value, "edit");
});
