import assert from "node:assert/strict";
import test from "node:test";

import { chatBrowserAccess, createChatUrlGuard } from "../src/agent-task/chat-url-policy.js";
import { createBrowserWriteAccessExecutor } from "../src/browser/browser-write-access-executor.js";
import { createResumeUploadExecutor } from "../src/browser/resume-upload-executor.js";

/** One page permission, as the gate keeps it: for one tab, while the user may look at another. */
function browser() {
  const state = { tab: "tab-1", granted: null as string | null, log: [] as string[] };
  const operator = {
    checkWriteAccess: () => state.granted === state.tab ? { ok: true as const } : { ok: false as const, message: "" },
    isWriteAccessGranted: () => state.granted !== null,
    isReviewing: () => false,
    getFillLog: () => state.log as never,
    grantWriteAccess: () => { state.granted = state.tab; },
    revokeWriteAccess: () => { state.granted = null; state.log.length = 0; },
    activeWriteTarget: () => ({ tabId: state.tab, origin: "https://jobs.example" }),
    uploadFile: async () => ({ cancelled: false }),
  };
  const chat = (conversationId: string) => {
    const guard = createChatUrlGuard({
      conversationId, tasks: { findRunningByConversation: async () => null },
      browser: { getActiveTab: () => null }, userTexts: () => [], operator: operator as never,
    });
    const owner = chatBrowserAccess(operator as never, conversationId);
    return {
      call: (name: string) => guard({ toolCall: { name }, args: {} } as never),
      acceptAccess: () => createBrowserWriteAccessExecutor(operator as never, owner).execute({
        request: {} as never, payload: { reason: "填表", tabId: state.tab, origin: "https://jobs.example" },
      }),
      acceptUpload: () => createResumeUploadExecutor(operator as never, {
        original: { describe: async () => ({ hash: "h", filename: "简历.pdf" }), stage: async () => "p" },
      } as never, owner).execute({ request: {} as never, payload: {
        kind: "original", id: "f", title: "简历", hash: "h", filename: "简历.pdf", fillId: "1", fieldLabel: "简历",
        tabId: state.tab, origin: "https://jobs.example", reason: "上传",
      } }),
    };
  };
  return { state, operator, chat };
}

test("two chats wait with a card each: the accepted card decides which chat may write", async () => {
  const { chat } = browser();
  const first = chat("first");
  const second = chat("second");
  await first.call("request_write_access");
  await second.call("request_write_access");
  await first.acceptAccess();
  assert.equal(await first.call("browser_fill_field"), undefined);
  assert.equal((await second.call("browser_fill_field"))?.block, true);
});

test("an upload accepted in another chat does not carry the first chat's permission to its page", async () => {
  const { state, chat } = browser();
  const first = chat("first");
  const second = chat("second");
  await first.acceptAccess();
  state.tab = "tab-2";
  await second.acceptUpload();
  assert.equal(state.granted, null, "one file was allowed, nothing to go on writing");

  await first.acceptAccess();
  state.tab = "tab-3";
  state.log.push("姓名");
  await assert.rejects(second.acceptUpload(), /还没有审核/u);
  assert.deepEqual([state.granted, state.log], ["tab-2", ["姓名"]]);
});

test("an upload in the chat that has the permission moves it along, as before", async () => {
  const { state, chat } = browser();
  const first = chat("first");
  await first.acceptAccess();
  state.tab = "tab-2";
  await first.acceptUpload();
  assert.equal(state.granted, "tab-2");
  assert.equal(await first.call("browser_fill_field"), undefined);
});
