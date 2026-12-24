import assert from "node:assert/strict";
import test from "node:test";

import {
  browserSitePolicyForOrigin,
  GMAIL_PERSONAL_SITE_POLICY,
  isBrowserSitePolicyAllowed,
  NETEASE_163_PERSONAL_SITE_POLICY,
  OUTLOOK_PERSONAL_SITE_POLICY,
  QQ_MAIL_SITE_POLICY,
} from "../src/browser/site-policy-registry.js";

test("personal Webmail policies are explicit, supervised and send-denied", () => {
  const cases = [
    [QQ_MAIL_SITE_POLICY, ["mail.qq.com"]],
    [GMAIL_PERSONAL_SITE_POLICY, ["mail.google.com"]],
    [OUTLOOK_PERSONAL_SITE_POLICY, [
      "outlook.live.com", "outlook.office.com", "outlook.cloud.microsoft",
      "outlook.office365.com",
    ]],
    [NETEASE_163_PERSONAL_SITE_POLICY, ["mail.163.com", "hw.mail.163.com"]],
  ] as const;
  for (const [policy, domains] of cases) {
    assert.equal(policy.status, "candidate");
    assert.equal(policy.loginMode, "user_takeover");
    assert.deepEqual(policy.domains, domains);
    assert.ok(policy.deniedActions.includes("mail.send"));
    assert.ok(policy.deniedActions.includes("mail.delete"));
    assert.ok(policy.deniedActions.includes("attachment.download"));
    assert.match(policy.knownSideEffects[0]!, /已读/u);
  }
  assert.equal(
    browserSitePolicyForOrigin("https://mail.qq.com")?.id,
    QQ_MAIL_SITE_POLICY.id,
  );
  assert.equal(
    browserSitePolicyForOrigin("https://outlook.live.com")?.id,
    OUTLOOK_PERSONAL_SITE_POLICY.id,
  );
  assert.equal(
    browserSitePolicyForOrigin("https://outlook.office.com")?.id,
    OUTLOOK_PERSONAL_SITE_POLICY.id,
  );
  assert.equal(
    browserSitePolicyForOrigin("https://outlook.cloud.microsoft")?.id,
    OUTLOOK_PERSONAL_SITE_POLICY.id,
  );
  assert.equal(
    browserSitePolicyForOrigin("https://mail.163.com")?.id,
    NETEASE_163_PERSONAL_SITE_POLICY.id,
  );
  assert.equal(
    browserSitePolicyForOrigin("https://hw.mail.163.com")?.id,
    NETEASE_163_PERSONAL_SITE_POLICY.id,
  );
  assert.equal(browserSitePolicyForOrigin("https://exmail.qq.com"), undefined);
  assert.equal(browserSitePolicyForOrigin("https://tenant.sharepoint.com"), undefined);
  assert.equal(browserSitePolicyForOrigin("https://mail.126.com"), undefined);
});

test("mail can be copied from every known Webmail site without a developer setting, and nowhere else", () => {
  const previous = process.env.COOLTO_BROWSER_SITE_ACCEPTANCE_ORIGINS;
  delete process.env.COOLTO_BROWSER_SITE_ACCEPTANCE_ORIGINS;
  try {
    for (const origin of [
      "https://mail.qq.com", "https://wx.mail.qq.com", "https://outlook.live.com",
      "https://outlook.office.com", "https://outlook.cloud.microsoft",
      "https://mail.163.com", "https://hw.mail.163.com", "https://mail.google.com",
    ]) {
      assert.equal(isBrowserSitePolicyAllowed(origin, "capture_browser_mail_event"), true, origin);
    }
    for (const origin of [
      "https://exmail.qq.com", "https://mail.qq.com.evil.example", "http://mail.163.com",
      "https://mail.126.com", "https://www.google.com", "https://example.com",
    ]) {
      assert.equal(isBrowserSitePolicyAllowed(origin, "capture_browser_mail_event"), false, origin);
    }
    assert.equal(isBrowserSitePolicyAllowed(null, "capture_browser_mail_event"), false);
  } finally {
    if (previous !== undefined) process.env.COOLTO_BROWSER_SITE_ACCEPTANCE_ORIGINS = previous;
  }
});

test("Gmail in the built-in browser is read-only for the Agent", () => {
  for (const tool of ["browser_fill_field", "browser_keypress", "browser_upload_file", "prepare_application_submission",
    "browser_download", "request_write_access"]) {
    assert.equal(isBrowserSitePolicyAllowed("https://mail.google.com", tool), false, tool);
  }
  assert.equal(isBrowserSitePolicyAllowed("https://mail.google.com", "browser_snapshot"), true);
});
