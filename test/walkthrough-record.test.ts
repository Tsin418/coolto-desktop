import assert from "node:assert/strict";
import test from "node:test";
import { ref } from "vue";

import { mountComposable, settle } from "./support/renderer-mount.js";

(globalThis as any).window = { addEventListener: () => undefined, removeEventListener: () => undefined };
(globalThis as any).document = { querySelector: () => null, querySelectorAll: () => [] };
const { useAppLifecycle } = await import("../src/desktop/renderer/src/app/use-app-lifecycle.js" as string);

test("recording the job of the open panel from the built-in browser lets the queue go on", async () => {
  const calls: string[] = [];
  let request: (value: unknown) => void = () => undefined;
  const off = () => () => undefined;
  const shell = {
    current: ref(), activeView: ref("today"), workspaceOpen: ref(true), agentTaskFocusRequest: ref(), browserPageHandoff: ref(),
    applyingJobId: ref("j1"),
    closeApply: () => { calls.push("closed"); },
    recordedElsewhere: async (jdId: string, applicationId: string) => { calls.push(`recorded ${jdId} ${applicationId}`); },
    applicationRecorded: async () => { calls.push("recorded alone"); },
    reportError: (message: string) => { calls.push(message); },
    desktopApi: {
      platform: "win32", apply: { get: async () => null },
      applications: { list: async () => ({ items: [] }), prepareCreate: async () => ({ id: "p" }), executeProposal: async () => ({ id: "app1" }) },
      browser: { onAppRequest: (listener: typeof request) => { request = listener; return () => undefined; } },
      fillPad: { onRecorded: off, onShowPage: off, close: async () => undefined }, calendar: { onOpenInterview: off },
      mailboxes: { onOpen: off }, agentTasks: { onOpenConversation: off },
    },
  };
  const mounted = mountComposable(() => useAppLifecycle(shell, ref(), ref(false)));
  try {
    request({ kind: "record-application", initial: { jdId: "j1", companyName: "星河", roleName: "后端", deliveryMethod: "form_fill" } });
    await settle();
    await settle();
    assert.deepEqual(calls, ["recorded j1 app1"]);
  } finally { mounted.unmount(); }
});
