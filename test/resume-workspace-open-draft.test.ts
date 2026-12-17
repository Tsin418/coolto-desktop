import assert from "node:assert/strict";
import test from "node:test";

import { deferred } from "./support/renderer-mount.js";

// The renderer reads window.coolto when desktop-api is first imported.
type Edit = { artifactId: string; target: { bulletId: string }; text: string };
let stored: Record<string, any> = {};
let editHandler: (input: Edit) => Promise<any> = async (input) => bump(input.artifactId);
function draft(id: string, revision = 1, pendingChange: unknown = null) {
  return { artifactId: id, revision, structure: {}, pendingChange, deliveryManifest: null } as any;
}
function bump(id: string) {
  const current = stored[id] ?? draft(id);
  stored[id] = { ...current, revision: current.revision + 1 };
  return structuredClone(stored[id]);
}
(globalThis as any).window = {
  coolto: {
    resumeDrafts: {
      list: async () => [],
      get: async (id: string) => structuredClone(stored[id] ?? draft(id)),
      edit: (input: Edit) => editHandler(input),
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

const typed = (artifactId: string, bulletId: string, text = "typed") => ({
  artifactId, target: { type: "bullet" as const, bulletId }, text,
});

test("opening a draft whose queued autosave is refused still shows the AI change", async () => {
  stored = { a: draft("a") };
  editHandler = async (input) => {
    if (stored[input.artifactId]?.pendingChange) throw new Error("请先接受或拒绝当前 AI 修改");
    return bump(input.artifactId);
  };
  const workspace = useResumeWorkspace();
  await workspace.openDraft("a");
  workspace.autosave(typed("a", "b1"));
  // The agent stores a pending AI change and emits resume.draft.updated.
  stored.a = draft("a", 2, { summary: "AI rewrite", changedBulletIds: ["b2"] });
  const shown = await workspace.openDraft("a");

  assert.ok(shown?.pendingChange, "openDraft gave up instead of showing the draft");
  assert.ok(workspace.activeDraft.value?.pendingChange);
  assert.equal(workspace.error.value, "请先接受或拒绝当前 AI 修改", "the refused autosave must stay visible");
});

test("a slow edit result of draft A does not replace draft B opened meanwhile", async () => {
  stored = {};
  const slow = deferred<any>();
  editHandler = () => slow.promise;
  const workspace = useResumeWorkspace();
  await workspace.openDraft("a");
  const editing = workspace.edit(typed("a", "b1", "new"));
  await workspace.openDraft("b");
  assert.equal(workspace.activeDraft.value?.artifactId, "b");

  slow.resolve(draft("a", 2));
  await editing;
  assert.equal(workspace.activeDraft.value?.artifactId, "b");
  assert.equal(workspace.activeDraft.value?.revision, 1);
});

test("an edit result is not drawn while later edits of the same draft are still pending", async () => {
  stored = {};
  const first = deferred<any>();
  const results = [first.promise];
  editHandler = (input) => results.shift() ?? Promise.resolve(bump(input.artifactId));
  const workspace = useResumeWorkspace();
  await workspace.openDraft("a");
  const firstEdit = workspace.edit(typed("a", "b1"));
  // The user is already typing into another bullet of the same draft.
  workspace.autosave(typed("a", "b2"));
  first.resolve(draft("a", 7));
  await firstEdit;
  assert.equal(workspace.activeDraft.value?.revision, 1, "redrawing would wipe the text being typed into b2");

  assert.equal(await workspace.flushPendingEdits(), true);
  assert.equal(workspace.activeDraft.value?.revision, 2);
});
