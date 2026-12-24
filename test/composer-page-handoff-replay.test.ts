import assert from "node:assert/strict";
import test from "node:test";

import { nextTick, ref } from "vue";

import type { BrowserPageHandoffNavigationRequest } from
  "../src/browser/browser-agent-task-navigation.js";
import { mountComposable } from "./support/renderer-mount.js";

// Renderer modules use bundler resolution; non-literal specifiers keep them
// out of the Node tsc program while tsx still loads the real modules.
const channelModule = "../src/desktop/renderer/src/browser/browser-page-handoff-channel.js";
const handoffModule = "../src/desktop/renderer/src/chat/use-composer-page-handoff.js";
const { publishBrowserPageHandoff } = (await import(channelModule)) as {
  publishBrowserPageHandoff(request: BrowserPageHandoffNavigationRequest): void;
};
const { useComposerPageHandoff } = (await import(handoffModule)) as {
  useComposerPageHandoff(input: {
    draft(text: string): void;
    analyze(text: string): void;
    blocked(): boolean;
  }): { drop(): void };
};

// ChatComposerHost lives inside the chat view: it unmounts whenever the user
// opens Experiences / Library / Tracker and mounts again on the way back.
function mountComposerHost(calls: { analyze: string[]; draft: string[] }, blocked = () => false) {
  return mountComposable(() => useComposerPageHandoff({
    draft: (text: string) => { calls.draft.push(text); },
    analyze: (text: string) => { calls.analyze.push(text); },
    blocked,
  }));
}

let sequence = 0;
function publish(intent?: "analyze_jd") {
  sequence += 1;
  publishBrowserPageHandoff({
    sequence,
    page: {
      title: `Role ${sequence}`,
      url: `https://jobs.example/roles/${sequence}`,
      ...(intent ? { intent } : {}),
    },
  });
}

test("an Analyze JD handoff reaches the agent once, not again on every return to chat", () => {
  const calls = { analyze: [] as string[], draft: [] as string[] };
  const first = mountComposerHost(calls);
  publish("analyze_jd");
  assert.equal(calls.analyze.length, 1);
  first.unmount();
  for (let visit = 0; visit < 3; visit += 1) mountComposerHost(calls).unmount();
  assert.equal(calls.analyze.length, 1, "the same page was sent to the agent again");
  assert.equal(calls.draft.length, 0);
});

test("a handoff published before chat mounts is delivered once on arrival", () => {
  const calls = { analyze: [] as string[], draft: [] as string[] };
  publish();
  const first = mountComposerHost(calls);
  assert.equal(calls.draft.length, 1, "the pending handoff was not delivered when chat opened");
  first.unmount();
  mountComposerHost(calls).unmount();
  assert.equal(calls.draft.length, 1, "the composer draft was replaced again by an old handoff");
});

test("a newer handoff is still delivered after an older one was consumed", () => {
  const calls = { analyze: [] as string[], draft: [] as string[] };
  const host = mountComposerHost(calls);
  publish();
  publish("analyze_jd");
  host.unmount();
  assert.equal(calls.draft.length, 1);
  assert.equal(calls.analyze.length, 1);
  publish();
  mountComposerHost(calls).unmount();
  assert.equal(calls.draft.length, 2, "a handoff published while chat was closed was lost");
});

test("a page handed over while an answer is written is sent once when the answer ends", async () => {
  const calls = { analyze: [] as string[], draft: [] as string[] };
  const blocked = ref(true);
  const host = mountComposerHost(calls, () => blocked.value);
  publish("analyze_jd");
  publish("analyze_jd");
  assert.equal(calls.analyze.length, 0);
  blocked.value = false;
  await nextTick();
  assert.deepEqual(calls.analyze.map((text) => text.includes(`Role ${sequence}`)), [true], "only the page clicked last");
  blocked.value = true;
  await nextTick();
  blocked.value = false;
  await nextTick();
  assert.equal(calls.analyze.length, 1);
  host.unmount();
});

test("a page that waits survives a look at another page of the app, and can be dropped", async () => {
  const calls = { analyze: [] as string[], draft: [] as string[] };
  mountAndHand(calls).unmount();
  mountComposerHost(calls).unmount();
  assert.equal(calls.analyze.length, 1);
  const host = mountAndHand(calls);
  host.result.drop();
  host.unmount();
  mountComposerHost(calls).unmount();
  assert.equal(calls.analyze.length, 1);
});

function mountAndHand(calls: { analyze: string[]; draft: string[] }) {
  const host = mountComposerHost(calls, () => true);
  publish("analyze_jd");
  return host;
}
