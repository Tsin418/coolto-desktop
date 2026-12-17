import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";

// The renderer reads window.coolto when desktop-api is first imported.
const calls: string[] = [];
let refuseEdits = true;
function draft(id: string, revision = 1) {
  return {
    artifactId: id,
    revision,
    structure: { layout_tuning: {} },
    pendingChange: null,
    deliveryManifest: null,
  } as any;
}
(globalThis as any).window = {
  coolto: {
    resumeDrafts: {
      list: async () => [],
      get: async (id: string) => draft(id),
      edit: async (input: { artifactId: string }) => {
        calls.push("edit");
        if (refuseEdits) throw new Error("简历内容不能为空");
        return draft(input.artifactId, 2);
      },
      restore: async (input: { artifactId: string }) => draft(input.artifactId, 3),
      reject: async (id: string) => draft(id, 3),
      setLineSpacing: async () => { calls.push("setLineSpacing"); return draft("a", 4); },
      exportPdf: async () => { calls.push("exportPdf"); return { status: "exported", filename: "a.pdf" }; },
      save: async (input: { artifactId: string }) => { calls.push("save"); return draft(input.artifactId, 5); },
    },
  },
};

interface Ref<T> { value: T }
interface ResumeWorkspace {
  activeDraft: Ref<{ artifactId: string; revision: number; pendingChange: unknown } | undefined>;
  error: Ref<string | undefined>;
  localSaveState: Ref<string>;
  lineSpacing: { commit(value: number): Promise<void> };
  openDraft(artifactId: string): Promise<{ pendingChange: unknown } | undefined>;
  edit(input: unknown): Promise<void>;
  autosave(input: unknown): void;
  flushPendingEdits(): Promise<boolean>;
  restore(input: unknown): Promise<void>;
  resolvePending(decision: "accept" | "reject"): Promise<void>;
  exportActiveDraft(): Promise<void>;
  saveActiveDraft(): Promise<void>;
}
// Renderer modules use bundler resolution; a non-literal specifier keeps them
// out of the Node tsc program while tsx still loads the real composable.
const workspaceModule = "../src/desktop/renderer/src/resume-workspace/use-resume-workspace.js";
const { useResumeWorkspace } = (await import(workspaceModule)) as {
  useResumeWorkspace(): ResumeWorkspace;
};

const blank = (artifactId: string, bulletId = "b1") => ({
  artifactId, target: { type: "bullet" as const, bulletId }, text: "",
});

beforeEach(() => {
  calls.length = 0;
  refuseEdits = true;
});

test("reopening a draft forgets its refused edit so export and save-to-library run", async () => {
  const workspace = useResumeWorkspace();
  await workspace.openDraft("a");
  await workspace.edit(blank("a"));
  assert.equal(workspace.localSaveState.value, "error");

  await workspace.openDraft("a");
  assert.equal(workspace.localSaveState.value, "saved");
  assert.equal(workspace.error.value, undefined);
  await workspace.exportActiveDraft();
  await workspace.saveActiveDraft();
  assert.ok(calls.includes("exportPdf"));
  assert.ok(calls.includes("save"));
});

test("a refused edit of one draft never blocks another draft", async () => {
  const workspace = useResumeWorkspace();
  await workspace.openDraft("a");
  await workspace.edit(blank("a"));
  await workspace.openDraft("b");
  assert.equal(workspace.activeDraft.value?.artifactId, "b");
  await workspace.exportActiveDraft();
  assert.ok(calls.includes("exportPdf"));
});

test("rejecting the AI change or restoring a checkpoint forgets the refused edit", async () => {
  const workspace = useResumeWorkspace();
  await workspace.openDraft("a");
  await workspace.edit(blank("a"));
  await workspace.resolvePending("reject");
  await workspace.exportActiveDraft();
  assert.equal(calls.filter((call) => call === "exportPdf").length, 1);

  await workspace.edit(blank("a"));
  await workspace.restore({ artifactId: "a", checkpointId: "c1" });
  await workspace.saveActiveDraft();
  assert.ok(calls.includes("save"));
});

test("an action blocked by a refused edit shows that edit's error instead of doing nothing", async () => {
  const workspace = useResumeWorkspace();
  await workspace.openDraft("a");
  await workspace.edit(blank("a", "b1"));
  refuseEdits = false;
  // A later good edit of another bullet clears the visible message, but b1 is still unsaved.
  await workspace.edit({ ...blank("a", "b2"), text: "ok" });
  assert.equal(workspace.error.value, undefined);
  assert.equal(workspace.localSaveState.value, "error");

  await workspace.exportActiveDraft();
  assert.equal(calls.includes("exportPdf"), false);
  assert.equal(workspace.error.value, "简历内容不能为空");

  workspace.error.value = undefined;
  await workspace.saveActiveDraft();
  assert.equal(calls.includes("save"), false);
  assert.equal(workspace.error.value, "简历内容不能为空");

  workspace.error.value = undefined;
  await workspace.lineSpacing.commit(120);
  assert.equal(calls.includes("setLineSpacing"), false);
  assert.equal(workspace.error.value, "简历内容不能为空");
  assert.equal(workspace.localSaveState.value, "error");
});
