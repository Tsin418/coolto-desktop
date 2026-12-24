/** A table is saved row by row for some seconds; mail, notices and the user do not wait for it. */
import assert from "node:assert/strict";
import test from "node:test";

import { mail } from "./support/mail-samples.js";
import { lines, mailbox } from "./support/mailbox-fixture.js";
import { NOW, noticeDialog } from "./support/notice-tracker.js";
import { readTable } from "../src/tracker/sheet/columns.js";
import { parseDelimited } from "../src/tracker/sheet/delimited.js";
import { importRecords, undoImport, type SheetImportPorts } from "../src/tracker/sheet/import-run.js";
import { planRows } from "../src/tracker/sheet/plan.js";

const { ApplicationProposalService } = await import("../src/desktop/main/application-library/application-proposal-service.js");
const { ApplicationTrackerDetailService } = await import("../src/desktop/main/tracker/application-tracker-detail-service.js");
const { StatusEventReader } = await import("../src/desktop/main/tracker/status-event-reader.js");

type Tracker = Pick<Awaited<ReturnType<typeof noticeDialog>>, "store" | "applications" | "interviews" | "notes" | "reminders">;
function portsOf({ store, applications, interviews, notes, reminders }: Tracker): SheetImportPorts {
  const proposals = new ApplicationProposalService(store, applications);
  const detail = new ApplicationTrackerDetailService(new StatusEventReader(store), interviews, notes, reminders, store);
  return {
    applications: {
      get: (id) => applications.getApplication(id), list: (options) => applications.listApplications(options),
      prepareCreate: (input) => proposals.prepareCreate(input), prepareDelete: (id) => proposals.prepareDelete(id),
      executeProposal: (id) => proposals.execute(id),
    },
    detail: (id) => detail.get(id),
  };
}
const HEAD = "公司\t岗位\t投递日期\t状态";
const rows = (text: string) => {
  const table = readTable(parseDelimited(`${HEAD}\n${text}`), new Date(NOW));
  return planRows(table.rows, table.columns, [], new Date(NOW)).filter((row) => row.chosen).map((row) => row.record);
};
const INVITE = "【星河科技】张同学您好，邀请您参加后端开发工程师岗位的面试，时间：12月28日 14:00，线上视频。";

test("a notice pasted while the table is saved does not give its application twice", async () => {
  const tracker = await noticeDialog();
  const table = rows([
    "云帆网络\t产品经理\t2026-12-01\t已投", "星河科技\t后端开发工程师\t2026-12-02\t已投",
    "长风出行\t数据分析\t2026-12-03\t已投", "长风出行\t数据分析\t2026-12-10\t已投",
  ].join("\n"));
  assert.equal(table.length, 4);
  const ports = portsOf(tracker);
  const prepare = ports.applications.prepareCreate;
  let saved = false;
  ports.applications.prepareCreate = async (input) => {
    if (input.companyName === "星河科技" && !saved) {
      saved = true;
      const view = await tracker.notices.check({ text: INVITE });
      assert.ok(view.recognized && view.update, JSON.stringify(view));
      await tracker.notices.save(view.update.id);
    }
    return prepare(input);
  };
  const outcome = await importRecords(table, ports, {});
  assert.deepEqual(outcome.created.map(({ label }) => label), ["云帆网络 · 产品经理", "长风出行 · 数据分析", "长风出行 · 数据分析"]);
  assert.match(String(outcome.failed[0]?.reason), /刚才在别处已经记录过/u);
  const { items } = await tracker.applications.listApplications({ limit: 20 });
  const star = items.filter(({ companyName }) => companyName === "星河科技");
  assert.deepEqual(star.map(({ status }) => status), ["interviewing"]);
  // Taking the batch back leaves what the notice brought.
  assert.equal((await undoImport(outcome.created, ports, {})).removed, 3);
  assert.equal((await tracker.applications.listApplications({ limit: 20 })).items.length, 1);
  assert.equal((await tracker.interviews.list()).length, 1);
});

test("mail read while the table is saved finds its application, and undoing the table keeps that one", async () => {
  const box = await mailbox({ mails: [mail({
    uid: 2, from: "星河科技招聘 <hr@xinghe.example>", subject: "【星河科技】面试邀请",
    text: "张同学，您好。邀请您参加后端开发工程师岗位的面试，时间：12月28日 14:00，线上视频。",
  })] });
  try {
    const ports = portsOf(box);
    const outcome = await importRecords(rows("星河科技\t后端开发工程师\t2026-12-02\t已投\n云帆网络\t产品经理\t2026-12-01\t已投"), ports, {
      onProgress: (done) => { if (done === 1) looked = box.connected(); },
    });
    await looked;
    assert.equal(outcome.created.length, 2);
    const [found] = await box.watch.found();
    assert.equal(found?.companyName, "星河科技", lines(await box.watch.found()).join());
    const view = await box.notices.check({ text: await box.watch.text(found!.id) });
    assert.ok(view.recognized && view.update, JSON.stringify(view));
    await box.notices.save(view.update.id);
    const undone = await undoImport(outcome.created, ports, {});
    assert.deepEqual([undone.removed, undone.kept.map(({ label }) => label)], [1, ["星河科技 · 后端开发工程师"]]);
    assert.equal((await box.interviews.list()).length, 1);
  } finally { await box.close(); }
});
let looked: Promise<unknown> = Promise.resolve();
