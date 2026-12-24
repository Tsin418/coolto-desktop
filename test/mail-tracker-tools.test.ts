import assert from "node:assert/strict";
import test from "node:test";

import type { ApprovalDraft } from "../src/approvals/types.js";
import { wrapInternalPrompt } from "../src/agent/internal-prompt.js";
import { registerMailConnectionIpc } from "../src/desktop/main/mail-connections/mail-connection-ipc.js";
import { setHostLanguage } from "../src/desktop/main/host-language.js";
import { userMessageTexts } from "../src/desktop/main/mail-connections/user-message-texts.js";
import { createMailUpdateApprovalExecutor } from "../src/inbox-signals/inbox-action-approval-executor.js";
import type { MailUpdateView } from "../src/inbox-signals/mail-update-types.js";
import { createMailTrackerTools } from "../src/tools/mail-tracker-tools.js";

const view: MailUpdateView = {
  id: "proposal-1", applicationId: "app-secret-id", companyName: "Northwind Labs", roleName: "Backend Engineer",
  currentStatus: "applied", statusPath: ["rejected"], clearPendingConfirmation: false,
  evidenceQuotes: ["we will not move forward"], source: "mail", interview: null, finished: null, deadline: null, clashes: [], notes: [],
} as unknown as MailUpdateView;

test("the tool shows one card and writes only when it is accepted", async () => {
  const cards: Array<{ draft: ApprovalDraft; payload: unknown }> = [];
  const executed: string[] = [];
  const updates = {
    prepare: async () => view,
    execute: async (id: string) => { executed.push(id); return view; },
    noticeOf: () => undefined,
  } as never;
  const tool = createMailTrackerTools({ updates, approvals: {
    request: async (draft: ApprovalDraft, payload: unknown) => { cards.push({ draft, payload }); return { id: "approval-1" }; },
  } as never }).find((item) => item.name === "prepare_mail_tracker_update")!;
  const answer = await tool.execute("call", {
    applicationRef: "app_1", change: "rejected", evidenceQuotes: ["we will not move forward"],
  });
  assert.equal(cards.length, 1);
  assert.deepEqual(executed, []);
  assert.doesNotMatch(JSON.stringify(answer.content), /app-secret-id/u, "the model sees no internal ids");
  const result = await createMailUpdateApprovalExecutor(updates).execute({
    payload: cards[0]!.payload, decision: { type: "accept" },
  } as never);
  assert.deepEqual(executed, ["proposal-1"]);
  assert.equal(result.summary, "「投递与面试」已更新。");
});

test("only the user's own messages count as a mail, not the host's prompts or the model's text", () => {
  assert.deepEqual(userMessageTexts([
    { role: "user", content: "pasted mail", timestamp: 1 },
    { role: "user", content: [{ type: "text", text: wrapInternalPrompt("host text") }], timestamp: 2 },
    { role: "assistant", content: [{ type: "text", text: "made up mail" }], timestamp: 3 },
  ] as never), ["pasted mail"]);
});

test("the host reads a mail file from its bytes, in the language of the interface", async () => {
  const handlers = new Map<string, (...args: unknown[]) => unknown>();
  registerMailConnectionIpc({ handle: (name: string, handler: never) => handlers.set(name, handler) } as never,
    async () => { throw new Error("not needed"); });
  const read = (value: unknown) => handlers.get("mail-connections:read-mail-file")!({}, value);
  const mail = Buffer.from("From: HR <hr@x.example>\r\nSubject: Interview\r\n\r\nHello");
  try {
    setHostLanguage("en-US");
    assert.equal(read(new Uint8Array(mail)), "From: HR <hr@x.example>\nSubject: Interview\n\nHello");
  } finally { setHostLanguage("zh-CN"); }
  assert.match(read(new Uint8Array(mail)) as string, /^发件人：HR/u);
  assert.throws(() => read("C:/mail.eml"), /邮件文件无法读取/u, "a path is not accepted");
  assert.throws(() => read(new Uint8Array(21 * 1024 * 1024)), /20MB/u);
});
