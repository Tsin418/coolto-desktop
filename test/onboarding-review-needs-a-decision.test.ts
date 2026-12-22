import assert from "node:assert/strict";
import test from "node:test";
import { ref } from "vue";

import { mountComposable, settle } from "./support/renderer-mount.js";

// Closing the tour's test page ends its review with nothing accepted and nothing rejected.
// The tour took that for a finished review and moved on, so the user skipped the one step
// that teaches how to check what the Agent filled in.
const advanced: string[] = [];
const at = (step: string) => ({ version: 1, state: "in_progress", step, conversationId: null, completedAt: null });
(globalThis as unknown as { window: unknown }).window = {
  coolto: {
    browser: { close: async () => undefined },
    onboarding: {
      status: async () => at("browser_review"),
      start: async () => ({ status: at("browser_review"), conversation: null }),
      advance: async (action: string) => {
        advanced.push(action);
        return { status: at("tracking"), conversation: null };
      },
    },
  },
};

// Renderer modules use bundler resolution; non-literal specifiers keep them out of the Node tsc program.
const onboardingModule = "../src/desktop/renderer/src/onboarding/use-onboarding.js";
const { useOnboarding } = (await import(onboardingModule)) as {
  useOnboarding(shell: unknown): { active: { value: boolean }; error: { value: string | undefined } };
};

test("the browser step ends only after at least one field was accepted or rejected", async () => {
  const lastOutcome = ref<{ acceptedCount: number; rejectedCount: number; at: string }>();
  const mounted = mountComposable(() => useOnboarding({
    user: ref({ id: "u1" }), authenticatedReady: ref(true),
    fillProgress: { lastOutcome, dismissOutcome: () => undefined },
    activeView: ref("chat"), artifactOpen: ref(false), activeArtifactType: ref(""),
    resumeWorkspace: { clear: () => undefined, loadDrafts: async () => undefined, drafts: ref([]) },
    createChat: async () => undefined, reloadConversation: async () => undefined,
  }));
  await settle();
  assert.equal(mounted.result.error.value, undefined);
  assert.equal(mounted.result.active.value, true);

  lastOutcome.value = { acceptedCount: 0, rejectedCount: 0, at: "2026-12-22T00:00:00.000Z" };
  await settle();
  assert.deepEqual(advanced, [], "closing the page counted as a review");

  lastOutcome.value = { acceptedCount: 0, rejectedCount: 1, at: "2026-12-22T00:00:01.000Z" };
  await settle();
  assert.deepEqual(advanced, ["finish_browser_demo"]);
  mounted.unmount();
});
