import assert from "node:assert/strict";
import test from "node:test";

import { browserSitePolicyForOrigin, isBrowserSitePolicyAllowed } from "../src/browser/site-policy-registry.js";
import { recruitingSiteFamilyForHost } from "../src/browser/recruiting-site-policy.js";
import { evaluateClickTarget, type ClickTargetHint } from "../src/desktop/main/browser/browser-click-guards.js";

// Read-only site policies must cover every host of the same site (bare domain, other
// subdomains, trailing-dot FQDN); policies that grant more than generic stay exact.
const WRITE_TOOLS = ["browser_fill_field", "browser_click_element", "request_write_access", "browser_submit"];

test("other hosts of a candidate recruiting site stay read/navigation only", () => {
  for (const origin of [
    "https://linkedin.com", "https://hk.linkedin.com", "https://www.linkedin.com.",
    "https://zhipin.com", "https://m.zhipin.com", "https://www.jobsdb.com", "http://hk.linkedin.com",
  ]) {
    for (const tool of WRITE_TOOLS) {
      assert.equal(isBrowserSitePolicyAllowed(origin, tool), false, `${origin} ${tool}`);
    }
  }
  for (const tool of ["browser_snapshot", "extract_page", "browser_navigate", "browser_go_back"]) {
    assert.equal(isBrowserSitePolicyAllowed("https://hk.linkedin.com", tool), true, tool);
  }
  assert.equal(recruitingSiteFamilyForHost("M.ZhiPin.com.")?.siteId, "boss_zhipin");
});

test("suffix matching never grants a lookalike or subdomain more than generic", () => {
  for (const origin of ["https://linkedin.com.evil.example", "https://evillinkedin.com"]) {
    assert.equal(recruitingSiteFamilyForHost(new URL(origin).hostname), undefined, origin);
    assert.equal(isBrowserSitePolicyAllowed(origin, "browser_fill_field"), true, origin);
  }
  assert.equal(isBrowserSitePolicyAllowed("https://hk.linkedin.com", "browser_recruiting_form_observe"), false);
  for (const origin of ["https://jobs.boss-zhipin.test", "https://x.linkedin.test"]) {
    for (const tool of ["browser_recruiting_form_fill", "browser_recruiting_form_upload"]) {
      assert.equal(isBrowserSitePolicyAllowed(origin, tool), false, `${origin} ${tool}`);
    }
  }
});

test("webmail read-only policy covers subdomains, aliases and trailing-dot hosts", () => {
  const deleteButton: ClickTargetHint = {
    tagName: "BUTTON", type: "button", role: "button", ariaLabel: "删除", text: "删除", value: "",
    name: "", id: "", testId: "", title: "", href: "", className: "", download: false, inForm: false,
  };
  for (const origin of [
    "https://wx.mail.qq.com", "https://mail.qq.com.", "https://outlook.office365.com",
    "https://de.outlook.live.com", "https://MAIL.163.COM",
  ]) {
    assert.ok(browserSitePolicyForOrigin(origin), origin);
    assert.equal(isBrowserSitePolicyAllowed(origin, "browser_fill_field"), false, origin);
    assert.equal(evaluateClickTarget(deleteButton, origin).allow, false, origin);
  }
  assert.equal(browserSitePolicyForOrigin("https://exmail.qq.com"), undefined);
  assert.equal(browserSitePolicyForOrigin("https://mail.qq.com.evil.example"), undefined);
});

test("webmail capture still needs an exact acceptance origin on a subdomain", () => {
  const previous = process.env.COOLTO_BROWSER_SITE_ACCEPTANCE_ORIGINS;
  process.env.COOLTO_BROWSER_SITE_ACCEPTANCE_ORIGINS = "https://mail.163.com";
  try {
    assert.equal(isBrowserSitePolicyAllowed("https://mail.163.com", "capture_browser_mail_event"), true);
    assert.equal(isBrowserSitePolicyAllowed("https://x.mail.163.com", "capture_browser_mail_event"), false);
  } finally {
    if (previous === undefined) delete process.env.COOLTO_BROWSER_SITE_ACCEPTANCE_ORIGINS;
    else process.env.COOLTO_BROWSER_SITE_ACCEPTANCE_ORIGINS = previous;
  }
});
