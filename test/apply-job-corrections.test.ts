import assert from "node:assert/strict";
import test from "node:test";

import type { JdFormInput } from "../src/jd/library-types.js";
import { openStore } from "./support/tracker-real-store.js";

const { JdSyncStore } = await import("../src/desktop/main/jd-library/jd-sync-store.js");
const { jdFormInput } = await import("../src/desktop/main/jd-library/jd-change-mapping.js");
const { jobDelivery } = await import("../src/job-assets/job-delivery.js");

const FORM: JdFormInput = {
  title: "产品经理", rawText: "负责增长产品。\n邮件标题：姓名-岗位", company: "星河", location: null, sourceUrl: null, required: [], preferred: [],
};

async function setup(rawText = FORM.rawText) {
  const store = await openStore();
  const jds = new JdSyncStore(store, () => undefined);
  const run = async (prepared: Promise<{ id: string }>) => jds.proposals.execute((await prepared).id);
  const { jdId } = await run(jds.proposals.prepareCreate({ ...FORM, rawText }));
  const now = async () => jobDelivery(await jds.getJd(jdId)).delivery;
  const rewrite = async (text: string) =>
    run(jds.proposals.prepareUpdate(jdId, { ...jdFormInput(await jds.getJd(jdId)), rawText: text }));
  return { store, jds, jdId, now, rewrite };
}

test("a closing date added by hand does not hide what is added to the posting later", async (t) => {
  const { store, jds, jdId, now, rewrite } = await setup();
  t.after(() => store.close());
  await jds.proposals.saveDelivery(jdId, { ...await now(), deadline: "2027-01-10" });
  await rewrite(`${FORM.rawText}-学校\n简历发送至 hr@xinghe.com`);
  assert.deepEqual(await now(), {
    email: "hr@xinghe.com", mailSubject: "姓名-岗位-学校", attachmentName: null, deadline: "2027-01-10",
  });
});

test("what the user corrected stays, and an address that left the posting does not", async (t) => {
  const { store, jds, jdId, now, rewrite } = await setup("简历发送至 a@x.com 或 b@x.com\n邮件标题：姓名-岗位");
  t.after(() => store.close());
  await jds.proposals.saveDelivery(jdId, { ...await now(), email: "b@x.com", mailSubject: null });
  assert.deepEqual([(await now()).email, (await now()).mailSubject], ["b@x.com", null]);
  await rewrite("简历发送至 a@x.com\n邮件标题：姓名-岗位");
  assert.deepEqual([(await now()).email, (await now()).mailSubject], ["a@x.com", null]);
  await jds.proposals.saveDelivery(jdId, { ...await now(), email: null });
  assert.equal((await now()).email, null, "not by mail is a choice too");
  await assert.rejects(jds.proposals.saveDelivery(jdId, { ...await now(), email: "c@x.com" }), /岗位描述里/u);
});
