import assert from "node:assert/strict";
import test from "node:test";

import { parseReplyMail } from "../src/desktop/main/apply/apply-ipc-validation.js";

test("a reply goes to one plain address or to none yet", () => {
  const mail = (to: unknown) => ({ to, subject: "回复：面试\n邀请", body: "您好" });
  assert.deepEqual(parseReplyMail(mail("hr@xinghe.example")), { to: "hr@xinghe.example", subject: "回复：面试 邀请", body: "您好" });
  assert.equal(parseReplyMail(mail(null)).to, "");
  for (const bad of ["a@b.example,c@d.example", "a@b.example?bcc=c@d.example", "a@b.example&attach=C:/x", "王女士", 3]) {
    assert.throws(() => parseReplyMail(mail(bad)), /收件邮箱无效/u, String(bad));
  }
  assert.throws(() => parseReplyMail({ ...mail(null), attach: "x" }), /请求无效/u);
});
