import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const shared = new URL("../src/desktop/shared/", import.meta.url);
registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@desktop/")
    ? new URL(`${specifier.slice("@desktop/".length)}.ts`, shared).href : specifier, context),
});
// A computed path: the Node type check does not know the renderer's aliases.
(globalThis as any).window ??= { coolto: {} };
const { useChatRequests } = await import(
  new URL("../src/desktop/renderer/src/app/use-chat-requests.ts", import.meta.url).href,
);

test("preparing an interview from an application names its company", async () => {
  const sent: string[] = [];
  const requests = useChatRequests({
    createChat: async () => { sent.length = 0; return true; },
    send: async (text: string) => { sent.push(text); },
    setError: () => undefined,
  });
  await requests.startInterviewPrep("前端工程师", "字节跳动");
  assert.equal(sent.length, 1);
  assert.match(sent[0]!, /字节跳动/u);
  assert.match(sent[0]!, /前端工程师/u);
});

test("a request waits when no other chat may open, instead of going to the open one", async () => {
  const sent: string[] = [];
  const requests = useChatRequests({
    createChat: async () => false,
    send: async (text: string) => { sent.push(text); },
    setError: () => undefined,
  });
  assert.equal(await requests.startInterviewPrep("前端工程师", "字节跳动"), false);
  assert.equal(await requests.startMailUpdate("面试邀请"), false);
  assert.equal(await requests.startJdAction("generate", "jd-1", "前端工程师", "字节跳动"), false);
  assert.deepEqual(sent, []);
});
