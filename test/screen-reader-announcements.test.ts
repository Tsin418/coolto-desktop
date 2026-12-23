import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { nextTick, ref } from "vue";

import { useChatAnnouncements } from "../src/desktop/renderer/src/chat/use-chat-announcements.js";
import { announce, announcement, shortAnswer } from "../src/desktop/renderer/src/lib/announce.js";

const said = async () => {
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve, 90));
  return announcement.value;
};

function chat() {
  const state = {
    running: ref(false),
    runError: ref<string>(),
    pendingApproval: ref<any>(),
    current: ref<any>({ id: "c-1", experienceImportArtifacts: [],
      messages: [{ id: "m-1", role: "assistant", content: "旧回答" }] }),
  };
  useChatAnnouncements(state);
  announcement.value = "";
  return state;
}

test("a finished answer is announced, and read out when it is short", async () => {
  const state = chat();
  state.current.value.messages.push({ id: "m-2", role: "user", content: "有几条经历？" });
  state.running.value = true;
  assert.equal(await said(), "");
  state.running.value = false;
  await nextTick();
  // The message is loaded a moment after the run ended.
  state.current.value.messages.push({ id: "m-3", role: "assistant", content: "你有 **3** 条[经历](x)。" });
  assert.equal(await said(), "回答完成。 你有 3 条经历。");
});

test("an old answer, another conversation and a failed run are not announced as an answer", async () => {
  const state = chat();
  state.running.value = true;
  await nextTick();
  state.running.value = false;
  assert.equal(await said(), "");
  state.current.value = { id: "c-2", experienceImportArtifacts: [],
    messages: [{ id: "n-1", role: "assistant", content: "别处的回答" }] };
  assert.equal(await said(), "");
  state.running.value = true;
  await nextTick();
  state.runError.value = "连接失败";
  state.running.value = false;
  state.current.value.messages.push({ id: "n-2", role: "assistant", content: "半句" });
  assert.equal(await said(), "");
});

test("a request for approval is announced with its title", async () => {
  const state = chat();
  state.running.value = true;
  state.pendingApproval.value = { id: "p-1", title: "保存岗位" };
  assert.equal(await said(), "需要你确认：保存岗位");
});

test("what an accepted card did is said, but not again when the conversation is opened", async () => {
  const state = chat();
  state.current.value.approvalResults = [{ requestId: "p-1", outcome: "done", text: "偏好已保存。" }];
  assert.equal(await said(), "偏好已保存。");
  announcement.value = "";
  state.current.value = { ...state.current.value, id: "c-3" };
  assert.equal(await said(), "");
});

test("the same message twice is a change both times, and a long answer is not read out", async () => {
  announce("已保存");
  assert.equal(await said(), "已保存");
  announce("已保存");
  assert.equal(announcement.value, "");
  assert.equal(await said(), "已保存");
  assert.equal(shortAnswer("字".repeat(241)), "");
  assert.equal(shortAnswer("# 标题\n\n- 一\n- 二\n\n```js\nx\n```"), "标题 一 二");
});

// A region that arrives together with its text is often not read, so one waits from the start.
test("the main window holds the region for these messages all the time", () => {
  const app = readFileSync("src/desktop/renderer/src/App.vue", "utf8");
  assert.match(app, /^ {4}<LiveAnnouncer \/>$/mu);
  const card = readFileSync("src/desktop/renderer/src/components/ApprovalCard.vue", "utf8");
  assert.doesNotMatch(card, /aria-live/u);
});
