import assert from "node:assert/strict";
import test from "node:test";
import { ref } from "vue";

import { loadComponent, mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

registerSfc(["TodayResumeToOrganise"]);
let calls: string[] = [];
let experiences: unknown[] = [];
const store = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) };
(globalThis as any).window = { coolto: {
  experiences: { search: async () => ({ items: experiences }) },
  deliveryResumeFiles: { list: async () => [] }, library: { list: async () => [] },
  aiProvider: { get: async () => ({}) },
  attachments: { resumeKind: async () => "resume", keepOriginal: async () => { calls.push("keep"); return { title: "简历" }; } },
  agent: { pendingApprovals: async () => [] },
} };
// The variable keeps the renderer module out of the Node program of the type check.
const renderer = "../src/desktop/renderer/src/";
const { useHomeActions } = await import(`${renderer}app/home-actions.js`);

function home() {
  calls = [];
  return useHomeActions({
    current: ref({ id: "chat-1" }),
    conversationAttachment: { select: async () => "file", attachment: ref({ id: "a", filename: "简历.pdf" }) },
    send: async () => { calls.push("send"); },
  } as never, { nextJob: () => undefined, refresh: async () => { calls.push("refresh"); } });
}

test("the first resume is kept as a file to send before the model organises it", async () => {
  await home().run("importExperience");
  assert.deepEqual(calls, ["keep", "refresh", "send"]);
  experiences = [{}];
  await home().run("importExperience");
  assert.deepEqual(calls, ["send"], "later material is only organised");
  experiences = [];
});

test("today offers to organise a kept resume until the user says no", async () => {
  const card = await loadComponent("TodayResumeToOrganise", "today");
  const said: string[] = [];
  const view = mountSfc(card, { onAgain: () => said.push("again"), onChat: () => said.push("chat") });
  await settle();
  assert.match(view.root.text, /还没有整理成经历/u);
  for (const button of view.root.byTag("button")) await button.props.onClick?.({});
  await settle();
  assert.deepEqual(said, ["again", "chat"]);
  assert.doesNotMatch(view.root.text, /还没有整理成经历/u);
  view.unmount();
});
