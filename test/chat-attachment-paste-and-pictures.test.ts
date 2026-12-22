import assert from "node:assert/strict";
import test from "node:test";
import { effectScope } from "vue";

import { knownTexts } from "../src/desktop/renderer/src/i18n/locale.js";
import { settle } from "./support/tracker-sfc.js";

const captured: string[] = [];
(globalThis as any).window = {
  coolto: {
    agent: { onEvent: () => () => undefined },
    attachments: {
      list: async () => [],
      // As in the preload: only a file that exists on disk has a path to capture.
      selectFile: async (_id: string, file: { name: string; path?: string }) => {
        if (!file.path) return undefined;
        captured.push(file.name);
        return { id: "f-1", filename: file.name, sizeBytes: 3, addedAt: "2026-01-01T00:00:00.000Z" };
      },
    },
  },
};
const root = "../src/desktop/renderer/src";
const { useComposerDrop } = await import(`${root}/chat/use-composer-drop.js`);
const { useConversationAttachment } = await import(`${root}/attachments/use-conversation-attachment.js`);

function paste(files: unknown[], text = "") {
  const picked: unknown[] = [];
  let prevented = false;
  useComposerDrop({ selectAttachmentFile: (file: unknown) => { picked.push(file); }, selectResumeReference: () => undefined })
    .handlePaste({
      clipboardData: { files, getData: () => text }, preventDefault: () => { prevented = true; },
    });
  return { picked, prevented };
}

test("a pasted file is attached; pasted text stays text", () => {
  const file = { name: "简历.pdf" };
  assert.deepEqual(paste([file]), { picked: [file], prevented: true });
  assert.deepEqual(paste([], "你好"), { picked: [], prevented: false });
  // Office copies a picture of the text along with it.
  assert.deepEqual(paste([{ name: "image.png" }], "表格文字"), { picked: [], prevented: false });
});

// A pasted screenshot did nothing at all: it has no path, and nobody said so.
test("a file the chat cannot take is answered with what to do instead", async () => {
  const scope = effectScope();
  const attachment = scope.run(() => useConversationAttachment(() => "c-1"));
  await settle();
  const select = async (file: object) => {
    await attachment.selectFile(file);
    return attachment.error.value as string | undefined;
  };
  // PNG and JPG are read (see chat-picture-text.test.ts); other pictures say what to do instead.
  const picture = await select({ name: "image.webp", type: "image/webp" });
  assert.match(picture ?? "", /PNG 和 JPG.*截图/u);
  assert.equal(await select({ name: "证书.gif", type: "image/gif", path: "C:/证书.gif" }), picture);
  const unsaved = await select({ name: "未保存.pdf", type: "application/pdf" });
  assert.match(unsaved ?? "", /先保存/u);
  assert.deepEqual(captured, []);
  assert.equal(await select({ name: "简历.pdf", type: "application/pdf", path: "C:/简历.pdf" }), undefined);
  assert.deepEqual(captured, ["简历.pdf"]);
  for (const text of [picture, unsaved]) assert.ok(knownTexts()[text!], `not translated: ${text}`);
  scope.stop();
});
