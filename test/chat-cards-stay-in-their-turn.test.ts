import assert from "node:assert/strict";
import test from "node:test";

import { at, conversation, installChatApi, message, mountChatSession } from "./support/chat-session-harness.js";

// JD and match cards arrive while a run is going. When that run fails, or the
// user is on another conversation when it ends, the card has no message yet; it
// must not move to the reply of whatever the user asks next.
const jdCard = (second: number) => ({ type: "jd.proposal.created",
  data: { proposalId: `jd-${second}`, approvalRequestId: "r", status: "pending", createdAt: at(second) } });
const matchCard = (second: number) => ({ type: "match.report.created",
  data: { reportId: `match-${second}`, jdId: "jd", generatedAt: at(second) } });
const anchors = (cards: Array<{ anchorMessageId?: string }>) => cards.map((card) => card.anchorMessageId);

test("cards of a failed run stay with that request when a later run succeeds", async () => {
  const { api, emit } = installChatApi();
  const { chat, unmount } = await mountChatSession();
  await chat.selectConversation("A");
  api.agent.prompt = async () => {
    emit("A", jdCard(11));
    emit("A", matchCard(12));
    throw new Error("network down");
  };
  await chat.send("解析这个 JD");
  assert.deepEqual(anchors(chat.jdArtifacts.value), [undefined]);

  api.agent.prompt = async () => conversation("A", [
    message("user", 10, "解析这个 JD"), message("user", 20, "今天天气怎么样"), message("assistant", 21, "晴天"),
  ]);
  await chat.send("今天天气怎么样");
  assert.deepEqual(anchors(chat.jdArtifacts.value), ["user-10"], "the JD card moved to an unrelated answer");
  assert.deepEqual(anchors(chat.matchReports.value), ["user-10"], "the match card moved to an unrelated answer");
  unmount();
});

test("cards of a run that ended while another conversation was open stay in its turn", async () => {
  const { api, emit } = installChatApi();
  const { chat, unmount } = await mountChatSession();
  await chat.selectConversation("A");
  const firstTurn = [message("user", 10, "解析这个 JD"), message("assistant", 13, "已解析")];
  let finish!: () => void;
  api.agent.prompt = () => new Promise((resolve) => { finish = () => resolve(conversation("A", firstTurn)); });
  const sending = chat.send("解析这个 JD");
  emit("A", jdCard(11));
  emit("A", { type: "run.completed" });
  await chat.selectConversation("B");
  finish();
  await sending;

  api.conversations.get = async (id: string) => conversation(id, firstTurn);
  await chat.selectConversation("A");
  api.agent.prompt = async () => conversation("A",
    [...firstTurn, message("user", 20, "谢谢"), message("assistant", 21, "不客气")]);
  await chat.send("谢谢");
  assert.deepEqual(anchors(chat.jdArtifacts.value), ["assistant-13"]);
  unmount();
});

test("cards of the run that just answered go under its reply", async () => {
  const { api, emit } = installChatApi();
  const { chat, unmount } = await mountChatSession();
  await chat.selectConversation("A");
  api.agent.prompt = async () => {
    emit("A", jdCard(11));
    return conversation("A", [
      message("user", 10, "解析这个 JD"), message("assistant", 11, "正在解析"), message("assistant", 13, "已解析")]);
  };
  await chat.send("解析这个 JD");
  assert.deepEqual(anchors(chat.jdArtifacts.value), ["assistant-13"]);
  unmount();
});

test("a job card nobody can decide on any more goes away; a decided one stays", async () => {
  const { emit } = installChatApi();
  const { chat, unmount } = await mountChatSession();
  await chat.selectConversation("A");
  const pending = (second: number, approvalRequestId: string) =>
    emit("A", { ...jdCard(second), data: { ...jdCard(second).data, approvalRequestId } });
  const resolved = (requestId: string, decision: string) => emit("A", { type: "approval.resolved", requestId, decision });
  const shown = () => chat.jdArtifacts.value.map((card) => (card as { approvalRequestId?: string }).approvalRequestId);
  pending(1, "changed");
  resolved("changed", "custom");
  assert.deepEqual(shown(), [], "the user asked for something else, but the card still said it was waiting");
  pending(2, "older");
  resolved("older", "replaced");
  pending(3, "newer");
  assert.deepEqual(shown(), ["newer"]);
  resolved("newer", "reject");
  assert.deepEqual(shown(), ["newer"]);
  unmount();
});
