import assert from "node:assert/strict";
import test from "node:test";

import { knownTexts } from "../src/desktop/renderer/src/i18n/locale.js";

// A non-literal specifier keeps the renderer module out of the Node type check.
const root = "../src/desktop/renderer/src";
const { droppedMail } = await import(`${root}/mail/mail-file.js`);

const api = { mailConnections: { readMailFile: async () => "发件人：hr@x.example" } };
const file = (name: string) => ({ name, size: 3, arrayBuffer: async () => new ArrayBuffer(3) });

// Two .eml files dropped together: the second one disappeared silently.
test("of several mails one is placed in the draft, and the chat says so", async () => {
  const several = await droppedMail(api, file("面试.eml"), 1);
  assert.equal(several.text, "发件人：hr@x.example");
  assert.match(several.notice, /只放入了“面试\.eml”/u);
  assert.equal((await droppedMail(api, file("面试.eml"), 0)).notice, undefined);
  assert.ok(knownTexts()["一次只能放入一封邮件，这次只放入了“{name}”。其余的请再添加一次。"]);
});
