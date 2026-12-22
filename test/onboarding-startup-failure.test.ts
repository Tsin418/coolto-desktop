import assert from "node:assert/strict";
import test from "node:test";
import { ref } from "vue";

import { mountComposable, settle } from "./support/renderer-mount.js";

// What a user sees when startup or onboarding cannot read its own files.
const status = { fail: true };
(globalThis as unknown as { window: unknown }).window = {
  coolto: {
    onboarding: {
      status: async () => {
        if (status.fail) throw new Error("Error invoking remote method 'onboarding:status': Error: 首次体验进度无法读取，点击“跳过引导”即可直接使用 Coolto。");
        return { version: 1, state: "completed", step: "completed", conversationId: null, completedAt: "x" };
      },
      skip: async () => {
        status.fail = false;
        return { status: { version: 1, state: "completed", step: "completed", conversationId: null, completedAt: "x" }, conversation: null };
      },
    },
  },
};

// Renderer modules use bundler resolution; non-literal specifiers keep them out of the Node tsc program.
const onboardingModule = "../src/desktop/renderer/src/onboarding/use-onboarding.js";
const { useOnboarding } = (await import(onboardingModule)) as {
  useOnboarding(shell: unknown): {
    error: { value: string | undefined }; blocking: { value: boolean }; skip(): Promise<boolean>;
  };
};
test("an onboarding failure is shown as its reason, and skipping opens the workspace", async () => {
  const chats: string[] = [];
  const mounted = mountComposable(() => useOnboarding({
    workspaceOpen: ref(true), workspaceReady: ref(true),
    fillProgress: { lastOutcome: ref(undefined), dismissOutcome: () => undefined },
    activeView: ref("chat"), artifactOpen: ref(false), activeArtifactType: ref(""),
    resumeWorkspace: { clear: () => undefined, loadDrafts: async () => undefined, drafts: ref([]) },
    createChat: async () => { chats.push("new"); },
    reloadConversation: async () => undefined,
  }));
  await settle();
  const onboarding = mounted.result;
  assert.equal(onboarding.error.value, "首次体验进度无法读取，点击“跳过引导”即可直接使用 Coolto。");
  assert.equal(onboarding.blocking.value, true);
  assert.equal(await onboarding.skip(), true);
  assert.equal(onboarding.blocking.value, false);
  assert.deepEqual(chats, ["new"]);
  mounted.unmount();
});
