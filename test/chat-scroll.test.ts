import assert from "node:assert/strict";
import test from "node:test";
import { ref } from "vue";

import { conversation, message } from "./support/chat-session-harness.js";
import { mountComposable, settle } from "./support/renderer-mount.js";

// The end of the chat stayed hidden behind the composer when a run failed, and an answer that
// was being written pulled the user back down from whatever they had scrolled up to read.
const { useChatScroll } = await import(
  new URL("../src/desktop/renderer/src/chat/use-chat-scroll.ts", import.meta.url).href);

function chat() {
  const current = ref(conversation("A", [message("user", 1, "你好")]));
  const text = ref("");
  const error = ref<string>();
  const { result: scroller, unmount } = mountComposable(() =>
    useChatScroll(() => current.value, [text], [error])) as { result: { value: unknown }; unmount(): void };
  const jumps: string[] = [];
  let onScroll: (event: unknown) => void = () => undefined;
  const element = {
    scrollTop: 600, scrollHeight: 1000, clientHeight: 400,
    addEventListener: (_name: string, listener: typeof onScroll) => { onScroll = listener; },
    removeEventListener: () => undefined,
    scrollTo: ({ top, behavior }: { top: number; behavior: string }) => {
      jumps.push(behavior);
      element.scrollTop = top - element.clientHeight;
      onScroll({ currentTarget: element });
    },
  };
  scroller.value = element;
  const user = (top: number) => { element.scrollTop = top; onScroll({ currentTarget: element }); };
  const grow = async (value: string) => { element.scrollHeight += 100; text.value = value; await settle(); };
  const taken = async (change: () => void) => { change(); await settle(); return jumps.splice(0); };
  return { current, element, error, grow, jumps, scroller, taken, unmount, user };
}

test("an answer is followed while it grows, until the user scrolls up", async () => {
  const { grow, jumps, user, taken, current, unmount } = chat();
  await settle();
  await grow("第一句");
  assert.deepEqual(jumps.splice(0), ["smooth"]);
  user(200);
  await grow("第二句");
  assert.deepEqual(jumps, [], "the user was pulled away from what they read");
  assert.deepEqual(await taken(() => { current.value = conversation("A", [
    message("user", 1, "你好"), message("assistant", 2, "第二句")]); }), [], "nor when the answer ends");
  user(900);
  await grow("第三句");
  assert.deepEqual(jumps.splice(0), ["smooth"], "back at the end it follows again");
  unmount();
});

test("a sent message, an error and another conversation are always shown", async () => {
  const { user, taken, current, error, unmount } = chat();
  await settle();
  user(100);
  assert.deepEqual(await taken(() => { current.value = conversation("A", [
    message("user", 1, "你好"), message("assistant", 2, "好"), message("user", 3, "再说")]); }), ["smooth"]);
  user(100);
  assert.deepEqual(await taken(() => { error.value = "断线"; }), ["smooth"]);
  user(100);
  // Three messages again: only the id tells them apart.
  assert.deepEqual(await taken(() => { current.value = conversation("B", [
    message("user", 1, "甲"), message("assistant", 2, "乙"), message("assistant", 3, "丙")]); }), ["auto"]);
  unmount();
});

test("the chat is where it was left after another page was open", async () => {
  const { element, scroller, unmount, user, grow } = chat();
  await settle();
  await grow("第一句");
  user(200);
  const leaveAndReturn = async (meanwhile: string) => {
    scroller.value = undefined;
    await settle();
    await grow(meanwhile);
    element.scrollTop = 0;
    scroller.value = element;
    await settle();
    return element.scrollTop;
  };
  assert.equal(await leaveAndReturn("写到一半"), 200, "what the user was reading is on screen again");
  user(element.scrollHeight - 400);
  assert.equal(await leaveAndReturn("写完了"), element.scrollHeight, "who read along sees the end");
  unmount();
});
