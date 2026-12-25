import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

import { PROVIDER_ERRORS } from "../src/agent/provider-error-texts.js";
import { MODEL_TRANSIENT_ERROR } from "../src/agent/agent-errors.js";
import { loadComponent, mountSfc, registerSfc, settle, type FakeNode } from "./support/tracker-sfc.js";

const shared = new URL("../src/desktop/shared/", import.meta.url);
registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@desktop/")
    ? new URL(`${specifier.slice("@desktop/".length)}.ts`, shared).href : specifier, context),
});

const used: string[] = [];
const saved = [{ baseUrl: "https://api.moonshot.cn/v1" }];
(globalThis as { window?: unknown }).window = { coolto: {
  aiProvider: {
    get: async () => ({ baseUrl: "https://api.deepseek.com/v1", hasApiKey: true, others: saved }),
    use: async (baseUrl: string) => { used.push(baseUrl); },
  },
} };
registerSfc(["WritingError", "ChatRunError", "ModelErrorActions"]);

const buttons = (root: FakeNode) => root.byTag("button").map((button) => button.text.trim());

test("a model that could not write offers another saved service, and writes again after the switch", async () => {
  let retried = 0;
  const { root, unmount } = mountSfc(await loadComponent("WritingError"), { message: MODEL_TRANSIENT_ERROR, onRetry: () => { retried += 1; } });
  await settle();
  const other = root.byTag("button").find((button) => /继续$/u.test(button.text.trim()));
  assert.ok(other, buttons(root).join());
  other!.props.onClick();
  await settle();
  assert.deepEqual([used, retried], [["https://api.moonshot.cn/v1"], 1]);
  unmount();
});

test("outside the chat no new chat is offered, and another trouble stays a plain sentence", async () => {
  const long = mountSfc(await loadComponent("WritingError"), { message: PROVIDER_ERRORS.contextTooLong });
  await settle();
  assert.ok(!buttons(long.root).some((label) => label.includes("新对话")));
  assert.ok(buttons(long.root).some((label) => label.includes("打开 AI 设置")));
  long.unmount();
  const plain = mountSfc(await loadComponent("WritingError"), { message: "还没有经历可以参考，请先上传简历或添加经历" });
  await settle();
  assert.deepEqual(buttons(plain.root), []);
  plain.unmount();
});

test("with several saved services only the one used last is offered until the others are asked for", async (t) => {
  saved.push({ baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1" }, { baseUrl: "https://api.openai.com/v1" });
  t.after(() => { saved.length = 1; });
  const { root, unmount } = mountSfc(await loadComponent("WritingError"), { message: MODEL_TRANSIENT_ERROR });
  await settle();
  const switches = () => buttons(root).filter((label) => label.endsWith("继续"));
  assert.equal(switches().length, 1);
  root.byTag("button").find((button) => button.text.trim() === "其他服务")!.props.onClick({});
  await settle();
  assert.equal(switches().length, 3);
  // The pressed button is gone: the keyboard is on the first service it brought up.
  const offered = root.byTag("button").filter((button) => button.text.trim().endsWith("继续"));
  assert.deepEqual(offered.map((button) => button.focused), [0, 1, 0]);
  unmount();
});
