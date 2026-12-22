import assert from "node:assert/strict";
import test from "node:test";

import { isMailDraftLink, mailDraftLink } from "../src/desktop/shared/mail-draft-link.js";
import { parseFollowUpLoopInput } from "../src/desktop/main/agent-task/extended-loop-ipc.js";
import { followUpLoopTemplate } from "../src/tools/ai-native-extended-loop-templates.js";

const base = {
  conversationId: "conversation", goal: "跟进", applicationId: "app-1", checkIntervalHours: 24,
  expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
};

test("the follow-up task writes a draft and gets no access to any website", () => {
  const input = parseFollowUpLoopInput({ ...base, allowedDomains: ["mail.google.com"] });
  assert.equal("allowedDomains" in input, false);
  const grant = followUpLoopTemplate({ ...input, autoStartAfter: new Date().toISOString() });
  assert.deepEqual(grant.allowedDomains, []);
  assert.deepEqual(grant.allowedActions.filter((action) => action.startsWith("browser.")), []);
  assert.ok(grant.allowedActions.includes("follow_up.write"));
});

test("the mail link carries subject and body, or only the subject when the text is long", () => {
  const link = mailDraftLink("跟进：后端 & 平台", "您好，\n想了解进展。");
  const url = new URL(link.url);
  assert.equal(url.protocol, "mailto:");
  assert.equal(url.pathname, "", "the user picks the recipient");
  assert.equal(url.searchParams.get("subject"), "跟进：后端 & 平台");
  assert.equal(url.searchParams.get("body"), "您好，\r\n想了解进展。");
  assert.equal(link.withBody, true);
  assert.ok(!link.url.includes("+"), "mail programs show a plus as a plus");

  const long = mailDraftLink("跟进", "很长".repeat(500));
  assert.equal(long.withBody, false);
  assert.equal(new URL(long.url).searchParams.get("body"), null);
  assert.ok(isMailDraftLink(link.url) && isMailDraftLink(long.url));
});

test("the host opens a mail draft only: no recipient, no attachment, no other program", () => {
  for (const url of [
    "mailto:someone@example.com?subject=a", "mailto:?subject=a&attach=C:%5Csecret.txt",
    "mailto:?subject=a&bcc=x@example.com", "file:///C:/secret.txt", "ms-settings:privacy",
    `mailto:?subject=${"a".repeat(3000)}`, "not a url",
  ]) assert.equal(isMailDraftLink(url), false, url);
});
