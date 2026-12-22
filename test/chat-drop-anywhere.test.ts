import assert from "node:assert/strict";
import test from "node:test";
import { createRenderer, defineComponent } from "vue";

import { knownTexts } from "../src/desktop/renderer/src/i18n/locale.js";
import { settle } from "./support/tracker-sfc.js";

(globalThis as any).window = { coolto: {
  agent: { onEvent: () => () => undefined },
  attachments: {
    list: async () => [],
    selectFile: async (_id: string, file: { name: string }) =>
      ({ id: "f-1", filename: file.name, sizeBytes: 3, addedAt: "2026-01-01T00:00:00.000Z" }),
  },
} };
// Non-literal specifiers keep renderer modules out of the Node type check.
const root = "../src/desktop/renderer/src";
const { useComposerDrop } = await import(`${root}/chat/use-composer-drop.js`);
const { useConversationAttachment } = await import(`${root}/attachments/use-conversation-attachment.js`);

/** The message box inside a chat pane that only knows about listeners. */
function chat(blocked = () => false) {
  const listeners = new Map<string, (event: unknown) => void>();
  const pane = {
    addEventListener: (name: string, listener: (event: unknown) => void) => listeners.set(name, listener),
    removeEventListener: (name: string) => listeners.delete(name),
    contains: () => false,
  };
  const picked: Array<[string, number]> = [];
  const noop = () => undefined;
  const box = () => ({ closest: (name: string) => name === ".chat-pane" ? pane : null });
  const { createApp } = createRenderer<object, object>({
    createElement: box, createText: box, createComment: box, insert: noop, remove: noop, setText: noop,
    setElementText: noop, parentNode: () => null, nextSibling: () => null, patchProp: noop,
  });
  let drag: any;
  const app = createApp(defineComponent({ setup() {
    drag = useComposerDrop({
      selectAttachmentFile: (file: { name: string }, others: number) => { picked.push([file.name, others]); },
      selectResumeReference: noop, blocked,
    });
    return () => null;
  } }));
  app.mount({});
  const send = (type: string, names: string[], over: object = {}) => {
    const event = { currentTarget: pane, relatedTarget: null, defaultPrevented: false, ...over,
      preventDefault() { this.defaultPrevented = true; },
      dataTransfer: { types: names.length ? ["Files"] : ["text/plain"], files: names.map((name) => ({ name })), getData: () => "" } };
    listeners.get(type)?.(event);
    return event.defaultPrevented;
  };
  return { app, drag, listeners, picked, send };
}

// A resume dropped on the messages, not exactly on the message box, was ignored without a word.
test("a file dropped anywhere on the chat is attached", () => {
  const { app, drag, listeners, picked, send } = chat();
  assert.equal(send("dragover", ["简历.docx"]), true);
  assert.equal(drag.dragActive.value, true, "the box shows where the file goes");
  send("dragleave", ["简历.docx"]);
  assert.equal(drag.dragActive.value, false);
  send("drop", ["简历.docx"]);
  assert.deepEqual(picked, [["简历.docx", 0]]);
  send("drop", ["简历.docx"], { defaultPrevented: true });
  assert.equal(send("dragover", []), false, "selected text is not a file");
  assert.equal(picked.length, 1, "the message box took it already");
  app.unmount();
  assert.equal(listeners.size, 0);
});

test("while the box takes no input nothing is taken next to it either", () => {
  const { picked, send } = chat(() => true);
  assert.equal(send("dragover", ["简历.docx"]), false);
  send("drop", ["简历.docx"]);
  assert.deepEqual(picked, []);
});

// Two files dropped together: the second one disappeared silently.
test("of several files one is attached, and the chat says so", async () => {
  const { picked, send } = chat();
  send("drop", ["简历.docx", "简历.pdf"]);
  assert.deepEqual(picked, [["简历.docx", 1]]);
  const { effectScope } = await import("vue");
  const scope = effectScope();
  const attachment = scope.run(() => useConversationAttachment(() => "c-1"));
  await settle();
  await attachment.selectFile({ name: "简历.docx", type: "" }, 1);
  assert.match(attachment.error.value, /只附上了“简历\.docx”/u);
  await attachment.selectFile({ name: "简历.docx", type: "" });
  assert.equal(attachment.error.value, undefined);
  assert.ok(knownTexts()["一条消息只能带一个文件，这次只附上了“{name}”。其余的请在发送后再添加。"]);
  scope.stop();
});
