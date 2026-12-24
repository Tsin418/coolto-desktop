import assert from "node:assert/strict";
import test from "node:test";

import { installChatApi, mountChatSession, summary } from "./support/chat-session-harness.js";

test("a refused delete closes the dialog and says why", async () => {
  const { api } = installChatApi();
  const { chat, unmount } = await mountChatSession();
  await chat.selectConversation("A");
  // The main process refuses it while a scheduled task runs in B.
  api.conversations.delete = async () => {
    throw new Error("Error invoking remote method 'conversations:delete': Error: 正在处理上一条消息，请稍候再试。");
  };
  chat.openDialog("delete", summary("B"));
  await chat.confirmDialog();
  assert.equal(chat.dialog.value, undefined, "the dialog stayed open without an explanation");
  assert.equal(chat.runError.value, "正在处理上一条消息，请稍候再试。");
  assert.equal(chat.current.value?.id, "A");
  unmount();
});

test("the header shows the title that was saved, not the text that was typed", async () => {
  const { api } = installChatApi();
  const { chat, unmount } = await mountChatSession();
  await chat.selectConversation("A");
  api.conversations.rename = async (input) => summary(input.conversationId, input.title.slice(0, 80));
  chat.openDialog("rename", summary("A"));
  await chat.confirmDialog("长".repeat(100));
  assert.equal(chat.current.value?.title, "长".repeat(80));
  assert.equal(chat.dialog.value, undefined);
  unmount();
});

test("the open chat takes the name that a task gave it, and keeps one the user gave", async () => {
  const { api } = installChatApi();
  const { chat, unmount } = await mountChatSession();
  await chat.selectConversation("A");
  api.conversations.list = async () => [summary("A", "找三个后端岗位")];
  await chat.refreshConversationList();
  assert.equal(chat.current.value?.title, "A");
  chat.current.value!.title = "新对话";
  await chat.refreshConversationList();
  assert.equal(chat.current.value?.title, "找三个后端岗位");
  unmount();
});

test("a refused delete is told on the page that is open", async () => {
  const { api } = installChatApi();
  const told: string[] = [];
  const { chat, unmount } = await mountChatSession((message) => told.push(message));
  await chat.selectConversation("A");
  api.conversations.delete = async () => { throw new Error("正在处理上一条消息，请稍候再试。"); };
  chat.openDialog("delete", summary("B"));
  await chat.confirmDialog();
  assert.deepEqual(told, ["正在处理上一条消息，请稍候再试。"]);
  assert.equal(chat.runError.value, undefined, "only the chat shows this one");
  unmount();
});
