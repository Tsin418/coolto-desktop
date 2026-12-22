import assert from "node:assert/strict";
import test from "node:test";

import type { ConversationDetail, DesktopApprovalRequest } from "../src/desktop/shared/types.js";
import { settle } from "./support/renderer-mount.js";
import { at, conversation, installChatApi, message, mountChatSession, type ChatSession } from "./support/chat-session-harness.js";

// Approvals live in the main process and outlast the page: after a window reload (Ctrl+R, a
// crashed page) four chats showed no card, although the Agent still waited for an answer.
type CardSession = ChatSession & { pendingApproval: { value: DesktopApprovalRequest | undefined } };
const card = (id: string): DesktopApprovalRequest => ({
  id, actionType: "jd.save", risk: "sensitive", title: "保存岗位描述", description: "保存",
  preview: { summary: [] }, createdAt: "2026-12-22T16:00:00.000Z",
});

const shownCard = (chat: CardSession): string | undefined => chat.pendingApproval.value?.id;

async function openChat(pendingApprovals: (id: string) => Promise<DesktopApprovalRequest[]>) {
  const { api, emit } = installChatApi();
  Object.assign(api.agent, { pendingApprovals });
  const { chat, unmount } = await mountChatSession();
  return { chat: chat as CardSession, emit, unmount };
}

test("a page that was loaded again shows the card its chat is waiting for", async () => {
  const { chat, unmount } = await openChat(async (id) => id === "A" ? [card("waiting-A")] : []);
  await chat.selectConversation("A");
  assert.equal(shownCard(chat), "waiting-A");
  await chat.selectConversation("B");
  assert.equal(shownCard(chat), undefined);
  await chat.selectConversation("A");
  assert.equal(shownCard(chat), "waiting-A");
  unmount();
});

test("a card that no longer waits is not shown again", async () => {
  let waiting = [card("waiting-A")];
  const { chat, unmount } = await openChat(async (id) => id === "A" ? waiting : []);
  await chat.selectConversation("A");
  waiting = [];
  await chat.selectConversation("B");
  await chat.selectConversation("A");
  assert.equal(shownCard(chat), undefined);
  unmount();
});

test("a chat still opens, with the card this page knows, when the cards cannot be read", async () => {
  const { chat, emit, unmount } = await openChat(async () => { throw new Error("busy"); });
  await settle();
  emit("A", { type: "approval.required", request: card("seen-A") });
  await chat.selectConversation("A");
  assert.equal(chat.current.value?.id, "A");
  assert.equal(shownCard(chat), "seen-A");
  unmount();
});

// Two habits asked for in one message made two cards; after the first answer the second was never shown.
test("the next waiting card is shown once the first is decided", async () => {
  const { api } = installChatApi();
  let waiting = [card("first"), { ...card("second"), createdAt: "2026-12-22T16:00:01.000Z" }];
  Object.assign(api.agent, {
    pendingApprovals: async (id: string) => id === "A" ? waiting : [],
    resolveApproval: async ({ requestId }: { requestId: string }) => {
      waiting = waiting.filter((item) => item.id !== requestId);
      return conversation("A", [message("user", 1, "记住两件事")]);
    } });
  const mounted = await mountChatSession();
  const chat = mounted.chat as CardSession & { resolveApproval(decision: unknown): Promise<void> };
  await chat.selectConversation("A");
  assert.equal(shownCard(chat), "second");
  await chat.resolveApproval({ type: "accept" });
  assert.equal(shownCard(chat), "first");
  await chat.resolveApproval({ type: "accept" });
  assert.equal(shownCard(chat), undefined);
  mounted.unmount();
});

test("accepting a restored card leaves the saved job in the chat, as it does without a reload", async () => {
  const { api } = installChatApi();
  const saved = { ...conversation("A", [message("user", 1, "保存这个岗位"), message("assistant", 2, "请确认。")]),
    jdArtifacts: [{ proposalId: "p1", approvalRequestId: "waiting-A", title: "后端开发工程师", status: "saved",
      jdId: "jd-1", requirements: [], createdAt: at(1), anchorMessageId: "assistant-2" }] } as unknown as ConversationDetail;
  Object.assign(api.agent, {
    pendingApprovals: async () => [card("waiting-A")], resolveApproval: async () => saved });
  const mounted = await mountChatSession();
  const chat = mounted.chat as CardSession & { resolveApproval(decision: unknown): Promise<void> };
  await chat.selectConversation("A");
  assert.equal(chat.jdArtifacts.value.length, 0);
  await chat.resolveApproval({ type: "accept" });
  assert.deepEqual(chat.jdArtifacts.value.map((item) => [item.anchorMessageId, (item as { status?: string }).status]),
    [["assistant-2", "saved"]]);
  mounted.unmount();
});
