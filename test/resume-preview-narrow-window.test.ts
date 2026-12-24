import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { ref } from "vue";

const read = (path: string) =>
  readFile(new URL(`../src/desktop/renderer/src/${path}`, import.meta.url), "utf8");

// At 200% zoom a normal window is narrower than 820 px. The preview was hidden there, so the
// button that opens it did nothing and an AI change could not be accepted or rejected.
test("a narrow window shows the resume preview in place of the chat", async () => {
  const css = await read("styles/base-resume-picker-dialog.css");
  const narrow = css.slice(css.indexOf("@media (max-width: 820px)"));
  const hidden = [...narrow.matchAll(/([^{}]+)\{\s*display: none;\s*\}/gu)].map((rule) => rule[1]!.trim());
  assert.ok(!hidden.some((selector) => selector.split(",").some((part) => part.trim() === ".artifact-panel")));
  assert.ok(hidden.includes(".workspace-body:has(> .artifact-panel) > .chat-pane"));
  assert.match(narrow, /\.artifact-panel \{\s*width: 100%;\s*min-width: 0;/u);
});

test("in a narrow window a new draft does not cover the running chat by itself", async () => {
  const shell = await read("app/use-app-shell.ts");
  assert.match(shell, /if \(!narrowScreen\.matches\) artifactOpen\.value = true;/u);
  assert.match(shell, /previewReplacesChat: \(\) => narrowScreen\.matches,/u);
});

test("there the preview opens when asked for, not after an answer or on entering a chat", async () => {
  const { useResumeConversationContext } = await import(
    "../src/desktop/renderer/src/app/use-resume-conversation-context.js"
  );
  for (const narrow of [true, false]) {
    const draft = { artifactId: "draft-1", title: "通用简历" };
    const artifactOpen = ref(false);
    const context = useResumeConversationContext({
      session: {
        workspaceReady: ref(false), conversations: ref([]), reloadConversation: async () => undefined,
        current: ref({ id: "c", activeResumeArtifactId: "draft-1" }), running: ref(false), runError: ref(),
      },
      workspace: { activeDraft: ref(draft), openDraft: async () => draft, refreshActive: async () => undefined },
      preview: { resumeOperationContext: ref(), activateLocalResumeContext: () => undefined, resetResumePreview: () => undefined },
      activeView: ref("chat"), activeArtifactType: ref("resume"), artifactOpen,
      closeNarrowSidebar: () => undefined, chatFree: () => true, previewReplacesChat: () => narrow,
      conversationsApi: { bindResume: async () => ({ id: "c" }), createForResume: async () => ({ id: "c" }) },
    } as unknown as Parameters<typeof useResumeConversationContext>[0]);
    assert.equal(await context.restoreCurrentResumeContext(), true);
    assert.equal(artifactOpen.value, !narrow, `narrow: ${narrow}`);
    await context.openResumeDraft("draft-1");
    assert.equal(artifactOpen.value, true);
  }
});
