import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { ref } from "vue";

const shared = new URL("../src/desktop/shared/", import.meta.url);
registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@desktop/")
    ? new URL(`${specifier.slice("@desktop/".length)}.ts`, shared).href : specifier, context),
});
// A computed path: the Node type check does not know the renderer's aliases.
const { useJobFlowNavigation } = await import(
  new URL("../src/desktop/renderer/src/app/use-job-flow-navigation.ts", import.meta.url).href,
);

test("preparing an interview from an application names its company", async () => {
  const sent: string[] = [];
  const navigation = useJobFlowNavigation({
    activeView: ref("applications"),
    closeNarrowSidebar: () => undefined,
    createChat: async () => { sent.length = 0; },
    send: async (text: string) => { sent.push(text); },
  });
  await navigation.startInterviewPrep("前端工程师", "字节跳动");
  assert.equal(sent.length, 1);
  assert.match(sent[0]!, /字节跳动/u);
  assert.match(sent[0]!, /前端工程师/u);
});
