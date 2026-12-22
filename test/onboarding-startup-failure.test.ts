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
const gateModule = "../src/desktop/renderer/src/privacy/use-privacy-gate.js";
const { useOnboarding } = (await import(onboardingModule)) as {
  useOnboarding(shell: unknown): {
    error: { value: string | undefined }; blocking: { value: boolean }; skip(): Promise<boolean>;
  };
};
const { usePrivacyGate } = (await import(gateModule)) as {
  usePrivacyGate(host: unknown): { open: { value: boolean } };
};

test("an onboarding failure is shown as its reason, and skipping opens the workspace", async () => {
  const chats: string[] = [];
  const mounted = mountComposable(() => useOnboarding({
    user: ref({ id: "u1" }), authenticatedReady: ref(true),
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

const accepted = { available: true, consent: { status: "accepted" }, restrictedRecovery: false };

test("a startup failure shows its reason, not a consent form that cannot be submitted", () => {
  const gate = (user: unknown, state: unknown) => usePrivacyGate({
    user: ref(user), privacyState: ref(state), deletionState: ref(undefined),
    acceptPrivacy: async () => undefined, declinePrivacy: async () => undefined,
  }).open.value;
  // auth:current failed: there is no user and nothing was learned about consent.
  assert.equal(gate(undefined, undefined), false);
  // With a user, consent that is unknown or not given still closes the workspace.
  assert.equal(gate({ id: "u1" }, undefined), true);
  assert.equal(gate({ id: "u1" }, { ...accepted, consent: null }), true);
  assert.equal(gate(undefined, { ...accepted, consent: null }), true);
  assert.equal(gate({ id: "u1" }, { ...accepted, restrictedRecovery: true }), true);
  assert.equal(gate({ id: "u1" }, accepted), false);
});
