/** Records from a spreadsheet, the wrap-up after an accepted offer, the mailbox dialog and the model usage. */
import { FOUND_JOB } from "../packaged-job-sites.mjs";
import { MOCK_MODEL } from "../packaged-mock-model.mjs";
import { closeSettings, openPage, openSettings, says } from "./common.mjs";

const count = "window.coolto.applications.list().then(({ items }) => items.length)";
const bar = (text) => `document.querySelector('[data-testid=sheet-batch]')?.innerText.includes(${JSON.stringify(text)})`;

/** A pasted table becomes applications at once, and the whole batch can be taken back. */
export async function applicationsFromSheet(run) {
  const { app, model } = run;
  const asked = model.seen.requests;
  const before = await app.js(count);
  const day = new Date(Date.now() - 7 * 86_400_000).toLocaleDateString("sv-SE");
  const table = ["公司\t岗位\t投递日期\t状态", ...["甲", "乙", "丙"].map((mark) => `表格公司${mark}（虚构）\t测试岗位${mark}\t${day}\t已投递`)];
  await openPage(run, "tracker");
  await app.click("[data-testid=sheet-open]");
  await app.fill("[data-testid=sheet-paste]", table.join("\n"));
  await app.click("下一步");
  await app.until("three rows to import", "document.querySelectorAll('[data-testid=sheet-row]').length === 3");
  await run.shot("sheet-preview");
  await app.click("[data-testid=sheet-import]");
  await app.until("the imported batch", bar("已导入 3 条"), 30_000);
  const imported = await app.js(count);
  if (imported !== before + 3) throw new Error(`Three were to be added: ${before} before, ${imported} after`);
  await app.until("the imported card on the board", says("表格公司甲（虚构）"));
  await app.click("[data-testid=sheet-undo]");
  await app.until("the undone batch", bar("已撤销 3 条"), 30_000);
  const left = await app.js(count);
  if (left !== before) throw new Error(`The undo left ${left} applications instead of ${before}`);
  await app.until("the cards to be gone", `!${says("表格公司甲（虚构）")}`);
  await app.click({ css: "[data-testid=sheet-batch] button", text: "知道了" });
  if (model.seen.requests !== asked) throw new Error("Importing the table asked the model");
}

/** Accepting one offer lists what else is still running, on today's page. */
export async function acceptOffer(run) {
  const { app } = run;
  await openPage(run, "tracker");
  await app.click({ css: ".tracker-card-open", text: FOUND_JOB.title });
  await app.click({ css: ".offer-section header button", text: "修改" });
  await app.click({ css: ".tracker-child-editor .dialog-select-trigger", text: "还在考虑" });
  await app.click({ css: ".dialog-select-option", text: "已接受" });
  await app.click({ css: ".tracker-child-editor button", text: "保存" });
  await app.until("the accepted offer", `window.coolto.applications.list().then(({ items }) =>
    items.some((item) => item.offer?.decision === 'accepted'))`);
  await app.until("the closed offer form", "!document.querySelector('.tracker-child-editor')");
  await openPage(run, "today");
  await app.until("the wrap-up with the other interview", `[...document.querySelectorAll('[data-testid=today-view] button')]
    .some((button) => button.innerText.includes('取消这场面试'))
    && ${says(`已接受 ${FOUND_JOB.company} 的 Offer，这些还没收尾`)}`);
}

/** The dialog opens and says why a Microsoft address cannot be connected; nothing is sent anywhere. */
export async function mailboxDialog(run) {
  const { app } = run;
  await openSettings(run, "connections");
  await app.click("[data-testid=mailbox-add]");
  await app.fill("[data-testid=mailbox-address]", "check@outlook.com");
  await app.until("the note about Outlook", `document.querySelector('.mailbox-dialog')?.innerText.includes('Coolto 连不上')`);
  if (await app.js("!document.querySelector('[data-testid=mailbox-connect]').disabled || Boolean(document.querySelector('[data-testid=mailbox-code]'))")) {
    throw new Error("An Outlook address could be connected");
  }
  await run.shot("mailbox-outlook");
  await app.fill("[data-testid=mailbox-address]", "check@qq.com");
  await app.until("the field for the code", "Boolean(document.querySelector('[data-testid=mailbox-code]'))");
  await app.click({ css: ".mailbox-dialog footer button", text: "取消" });
  await app.until("the closed dialog", "!document.querySelector('.mailbox-dialog')");
  await closeSettings(run);
}

/** What the stand-in model reported for each request is what the usage table adds up. */
export async function modelUsage(run) {
  const { app } = run;
  await openSettings(run, "ai");
  const row = await app.until("the usage of the model", `window.coolto.aiProvider.usage().then((view) =>
    view.month.find((item) => item.model === ${JSON.stringify(MOCK_MODEL)}))`);
  const counted = row.requests - row.unreported - row.failed;
  if (counted < 1 || row.input !== counted * 1000 || row.output !== counted * 100) {
    throw new Error(`Other numbers than the model reported: ${JSON.stringify(row)}`);
  }
  await app.click({ css: "[data-testid=ai-usage] button", text: "本月" });
  await app.until("the model in the table", `[...document.querySelectorAll('[data-testid=ai-usage] tbody tr')]
    .some((line) => line.innerText.includes(${JSON.stringify(MOCK_MODEL)})
      && line.innerText.replace(/,/g, '').includes(${JSON.stringify(String(row.input))}))`);
  await run.shot("usage");
  await closeSettings(run);
  return `${row.requests} requests, ${row.input} in, ${row.output} out`;
}
