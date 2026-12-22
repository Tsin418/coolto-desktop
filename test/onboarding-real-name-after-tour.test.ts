import assert from "node:assert/strict";
import test from "node:test";
import { ref } from "vue";

import { mountComposable, settle } from "./support/renderer-mount.js";

// The sidebar read the name once. During the tour that is the sample person, and it stayed
// there afterwards until the user opened the menu.
const at = (state: string) => ({ version: 1, state, step: "welcome", conversationId: null, completedAt: null });
let state = "in_progress";
(globalThis as unknown as { window: unknown }).window = {
  coolto: {
    browser: { close: async () => undefined },
    profile: { get: async () => ({ fullName: "Real User" }) },
    onboarding: {
      status: async () => at(state),
      start: async () => ({ status: at("in_progress"), conversation: null }),
      restart: async () => { state = "in_progress"; },
      skip: async () => { state = "completed"; return { status: at(state), conversation: null }; },
      complete: async () => { state = "completed"; return { status: at(state), conversation: null }; },
    },
  },
};

// Renderer modules use bundler resolution; non-literal specifiers keep them out of the Node tsc program.
const onboardingModule = "../src/desktop/renderer/src/onboarding/use-onboarding.js";
const nameModule = "../src/desktop/renderer/src/profile/profile-name.js";
const { useOnboarding } = await import(onboardingModule);
const { loadProfileName, profileName } = await import(nameModule);

test("the sidebar shows the user again as soon as the tour ends, however often it runs", async () => {
  const { result: tour, unmount } = mountComposable(() => useOnboarding({
    user: ref({ id: "u1" }), authenticatedReady: ref(true),
    fillProgress: { lastOutcome: ref(), dismissOutcome: () => undefined },
    activeView: ref("chat"), artifactOpen: ref(false), activeArtifactType: ref(""),
    resumeWorkspace: {
      clear: () => undefined, loadDrafts: async () => undefined, drafts: ref([]),
      flushPendingEdits: async () => true,
    },
    createChat: async () => undefined, reloadConversation: async () => undefined,
  } as never)) as unknown as {
    result: { active: { value: boolean }; skip(): Promise<boolean>; restart(): Promise<void>; complete(more: boolean): Promise<void> };
    unmount(): void;
  };
  await settle();
  assert.equal(tour.active.value, true);
  const sample = profileName.value;
  assert.match(sample, /示例|sample/u, "the tour shows its own person");

  await tour.skip();
  assert.equal(tour.active.value, false);
  assert.equal(profileName.value, "Real User");

  await tour.restart();
  await settle();
  assert.equal(profileName.value, sample);
  await tour.complete(false);
  assert.equal(profileName.value, "Real User");
  unmount();
});

test("a slow answer for the sample person does not replace the user's name", async () => {
  let answer: (value: unknown) => void = () => undefined;
  const slow = loadProfileName({ profile: { get: () => new Promise((resolve) => { answer = resolve; }) } });
  await loadProfileName({ profile: { get: async () => ({ fullName: "Real User" }) } });
  answer({ fullName: "Sample" });
  await slow;
  assert.equal(profileName.value, "Real User");
});
