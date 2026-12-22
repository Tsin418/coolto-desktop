import assert from "node:assert/strict";
import test from "node:test";

import { MailHttpError } from "../src/inbox-signals/mail-http.js";
import { explainMailReadError } from "../src/inbox-signals/mail-read-errors.js";

const NEXT = "2026-12-22T15:15:00.000Z";
const explain = (provider: "gmail" | "outlook", error: unknown) =>
  explainMailReadError(provider, error, NEXT).message;

test("a passing problem waits for the next check instead of asking the user", () => {
  for (const error of [
    new TypeError("fetch failed"), new DOMException("timed out", "TimeoutError"),
    new MailHttpError(429, "Mail API 429: {}"), new MailHttpError(503, "Mail API 503: {}"),
    new MailHttpError(403, 'Mail API 403: {"error":{"errors":[{"reason":"userRateLimitExceeded"}]}}'),
  ]) {
    const text = explain("gmail", error);
    assert.match(text, /task_wait/u, String(error));
    assert.ok(text.includes(NEXT));
    assert.doesNotMatch(text, /fetch failed|\{|设置/u, "no raw error, no pointless step for the user");
  }
});

test("a problem only the user can solve names the step", () => {
  const disabled = new MailHttpError(403,
    "Mail API 403: Gmail API has not been used in project 1 before or it is disabled.");
  assert.match(explain("gmail", disabled), /Google Cloud.*启用 Gmail API/u);
  assert.match(explain("outlook", new MailHttpError(403, "Mail API 403: ErrorAccessDenied")), /重新连接/u);
  assert.match(explain("outlook", new MailHttpError(401, "Mail API 401: {}")), /重新连接/u);
  assert.doesNotMatch(explain("gmail", disabled), /task_wait/u);
});

test("other errors stay as they are", () => {
  const known = new Error("邮箱授权已过期或被撤销，请在设置中重新连接该邮箱");
  assert.equal(explainMailReadError("gmail", known, NEXT), known);
});
