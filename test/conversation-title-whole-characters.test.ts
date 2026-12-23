import assert from "node:assert/strict";
import test from "node:test";

import { newConversationStore, removeConversationRunFiles } from "./support/conversation-run-harness.js";

test.after(removeConversationRunFiles);

const user = (content: string) => [{ role: "user", content, timestamp: 1 }] as never;

test("a derived title keeps or drops an emoji at the cut as a whole", async () => {
  const store = newConversationStore();
  const text = "帮我改简历".repeat(5);
  const cases = [
    [`${text}谢谢👍 后面的内容`, `${text}谢谢…`],
    // One visible character made of several code points: never cut to 👩 or 🇨.
    [`${text}好👩‍💻继续`, `${text}好…`],
    [`${text}好的🇨🇳继续`, `${text}好的…`],
    ["谢谢👍", "谢谢👍"],
  ] as const;
  for (const [content, expected] of cases) {
    const { id } = await store.create();
    const saved = await store.saveMessages(id, user(content));
    assert.equal(saved.title, expected);
    assert.equal(saved.title.isWellFormed(), true);
  }
});

test("a renamed title is never cut inside an emoji", async () => {
  const store = newConversationStore();
  const { id } = await store.create();
  assert.equal((await store.rename(id, `${"字".repeat(79)}🚀`)).title, "字".repeat(79));
  assert.equal((await store.rename(id, `${"字".repeat(78)}🚀`)).title, `${"字".repeat(78)}🚀`);
});

test("a title saved with half an emoji is shown without the broken half", async () => {
  const { presentConversationTitle } = await import("../src/desktop/main/conversation-presentation.js");
  const first = `${"帮我改简历".repeat(5)}谢谢👍 后面的内容`;
  assert.equal(presentConversationTitle(first.slice(0, 28), user(first)), `${"帮我改简历".repeat(5)}谢谢…`);
});
