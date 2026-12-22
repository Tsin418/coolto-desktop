import assert from "node:assert/strict";
import test from "node:test";

import {
  attachFile, contextFor, conversationRuntime, ConversationSelectedFiles, fauxAgent,
  fauxAssistantMessage, newConversationStore, removeConversationRunFiles,
} from "./support/conversation-run-harness.js";

// The composer sends the bound resume with every message, so "quote a resume and
// attach a file" is the normal case. Both host blocks then trail the user's text,
// and neither may reach the bubble or the sidebar title.
test.after(removeConversationRunFiles);

const { presentConversationTitle } = await import("../src/desktop/main/conversation-presentation.js");

const references = [
  ["resume", {
    resumeReference: {
      artifactId: "artifact-123", targetType: "resume" as const, targetId: "resume-123",
      label: "后端简历", source: "cloud" as const, resumeId: "resume-123", operationMode: "read_only" as const,
    },
  }],
  ["JD", { jdReference: { jdId: "jd-secret-42", title: "后端工程师", action: "match" as const } }],
] as const;

for (const [name, reference] of references) {
  test(`a message with a ${name} reference and an attachment shows only the user's text`, async () => {
    const { faux, agent } = fauxAgent([fauxAssistantMessage("好的，已看完附件。")]);
    const store = newConversationStore();
    const { id } = await store.create();
    const selectedFiles = new ConversationSelectedFiles();
    await attachFile(selectedFiles, id, `项目材料-${name}.md`);
    const context = contextFor(agent) as { currentUserMessage: { text?: string } };
    const runtime = conversationRuntime(() => context, store, { selectedFiles });

    await runtime.prompt({ conversationId: id, text: "看下附件", ...reference });

    const saved = await store.get(id);
    const user = saved.messages.find((message) => message.role === "user");
    assert.equal(user?.content, "看下附件");
    assert.equal(saved.title, "看下附件");
    assert.equal((await store.list()).find((item) => item.id === id)?.title, "看下附件");
    assert.equal(user?.attachments?.[0]?.filename, `项目材料-${name}.md`);
    // The model still receives both blocks, and tools still see the typed text.
    const sent = JSON.stringify(await store.loadMessages(id));
    assert.match(sent, name === "JD" ? /<jd_reference>/u : /<resume_reference>/u);
    assert.match(sent, /<attachment_notice>/u);
    assert.equal(context.currentUserMessage.text, "看下附件");
    assert.equal(faux.state.callCount, 1);
  });
}

test("a title that already saved leaked markup is shown without it", () => {
  const messages = [{
    role: "user", timestamp: 1,
    content: "看下附件\n\n<resume_reference>\nsource: cloud\nresume_id: r-1\n</resume_reference>\n\n" +
      "<attachment_notice>\n当前消息携带附件\n</attachment_notice>",
  }] as never;
  assert.equal(presentConversationTitle("看下附件 <resume_reference> sour", messages), "看下附件");
  assert.equal(presentConversationTitle("我自己取的标题", messages), "我自己取的标题");
});
