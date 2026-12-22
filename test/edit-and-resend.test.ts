import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { conversation, installChatApi, message, mountChatSession } from "./support/chat-session-harness.js";
import { loadComponent, mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";
import { mountComposable } from "./support/renderer-mount.js";

// A message that was answered could not be corrected: its text and file had to be entered again.
registerSfc(["ChatMessage", "Composer"]);
const { ConversationSelectedFiles } = await import("../src/desktop/main/conversation-selected-files.js");
const renderer = (path: string) => import(new URL(`../src/desktop/renderer/src/${path}`, import.meta.url).href);
const { api } = installChatApi();
const { editSentMessage } = await renderer("chat/edit-sent-message.ts");
const { publishComposerDraft } = await renderer("chat/composer-draft-channel.ts");
const { useConversationAttachment } = await renderer("attachments/use-conversation-attachment.ts");

test("a file that was sent can be put back from this computer, but only one the user chose in this chat", async () => {
  const directory = await mkdtemp(join(tmpdir(), "coolto-resend-"));
  try {
    const path = join(directory, "note.txt");
    await writeFile(path, "第一版", "utf8");
    const files = new ConversationSelectedFiles();
    const sent = await files.replace("A", path);
    files.remove("A", sent.id);
    assert.deepEqual(files.list("A"), []);
    await writeFile(path, "改过的一版", "utf8");
    const back = await files.restore("A", sent.id);
    assert.equal(back?.filename, "note.txt");
    assert.equal("path" in back!, false);
    const { content } = await files.forConversation("A").read(back!.id);
    assert.equal(Buffer.from(content).toString("utf8"), "改过的一版");

    assert.equal(await files.restore("B", sent.id), undefined, "another conversation never had it");
    await rm(path);
    await assert.rejects(files.restore("A", back!.id), (error: Error) => !error.message.includes(directory));
    files.release("A");
    assert.equal(await files.restore("A", sent.id), undefined);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("editing puts text, file and quoted part back into the box and changes no message", async () => {
  const file = { fileId: "f1", filename: "note.txt", type: "text", sizeBytes: 3, status: "saved" };
  const last = { ...message("user", 1, "把这条改短一点"), attachments: [file] };
  const asked: unknown[] = [];
  Object.assign(api, { attachments: { list: async () => [], restore: async (input: unknown) => {
    asked.push(input);
    return { id: "f2", filename: "note.txt", type: "text", sizeBytes: 3 };
  } } });
  api.conversations.get = async (id: string) => conversation(id, [last, message("assistant", 2, "好")] as never);
  const { chat, unmount } = await mountChatSession();
  await chat.selectConversation("A");
  const attachment = mountComposable(() => useConversationAttachment(() => "A")) as { result: any; unmount(): void };
  await settle();
  const { root } = mountSfc(await loadComponent("Composer"), {});
  await settle();
  const box = () => root.byTag("textarea")[0]!.props.modelValue ?? root.byTag("textarea")[0]!.value;
  const quoted = { artifactId: "a", targetType: "bullet", targetId: "b", label: "第一条" };

  publishComposerDraft("已经写了一半");
  await editSentMessage(last, { restoreFile: attachment.result.restore, reference: quoted });
  await settle();
  assert.equal(box(), "已经写了一半\n\n把这条改短一点", "what was typed already is not lost");
  assert.deepEqual(asked, [{ conversationId: "A", fileId: "f1" }]);
  assert.equal(attachment.result.attachment.value.id, "f2");
  assert.equal((globalThis as any).__trackerStubs?.ComposerResumeContext?.size > 0, true, "the quote is back");
  assert.equal(chat.current.value?.messages.length, 2);

  await editSentMessage(last, { restoreFile: attachment.result.restore });
  assert.equal(asked.length, 1, "a file that is attached now stays");
  attachment.unmount();
  unmount();
});

test("a file the app no longer knows is asked for by name", async () => {
  Object.assign(api, { attachments: { list: async () => [], restore: async () => undefined } });
  const view = mountComposable(() => useConversationAttachment(() => "A")) as { result: any; unmount(): void };
  await settle();
  await view.result.restore({ fileId: "f1", filename: "简历.pdf" });
  assert.match(view.result.error.value, /简历\.pdf.*重新添加/u);
  assert.equal(view.result.attachment.value, undefined);
  view.unmount();
});

test("only a message marked editable offers it", async () => {
  const component = await loadComponent("ChatMessage");
  let edits = 0;
  const label = (editable: boolean) => mountSfc(component, { message: message("user", 1, "你好"), editable,
    onEdit: () => { edits += 1; } }).root.byTag("button");
  assert.deepEqual(label(false), []);
  const [button] = label(true);
  assert.equal(button?.props["aria-label"], "编辑后重发");
  button!.props.onClick({});
  assert.equal(edits, 1);
});
