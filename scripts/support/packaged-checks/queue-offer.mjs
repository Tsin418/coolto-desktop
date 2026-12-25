/** Several saved jobs applied for one after another, and an offer taken from a pasted message. */
import { FOUND_JOB } from "../packaged-job-sites.mjs";
import { openPage } from "./common.mjs";

const count = "window.coolto.applications.list().then(({ items }) => items.length)";
const offered = `window.coolto.applications.list().then(({ items }) => items.find((item) => item.roleName === ${JSON.stringify(FOUND_JOB.title)} && item.offer))`;
const MORE_JOBS = [["打包检查岗位甲", "北岸数据（虚构）"], ["打包检查岗位乙", "东林科技（虚构）"]];

/** One is recorded, one is skipped, then the queue is ended; only the first becomes an application. */
export async function applyOneAfterAnother(run) {
  const { app } = run;
  await openPage(run, "find_jobs", "我的岗位");
  for (const [title, company] of MORE_JOBS) {
    await app.click("添加岗位");
    await app.fill(".tracker-create-dialog textarea", `【${title}】${company}\n任职要求：熟悉 Java。`);
    await app.fill(".jd-form-grid label:nth-child(1) input", title);
    await app.fill(".jd-form-grid label:nth-child(2) input", company);
    await app.click("保存");
    await app.until("the closed form", "!document.querySelector('.tracker-create-dialog')");
  }
  const before = await app.js(count);
  // A small window, where a notice at the bottom once lay on the buttons of the panel.
  await app.session.send("Emulation.setDeviceMetricsOverride", { width: 1024, height: 700, deviceScaleFactor: 0, mobile: false });
  await openPage(run, "today");
  await app.click({ css: "[data-testid=today-view] button", text: "连续投递" });
  const position = (index) => app.until(`job ${index} of the queue`,
    `document.querySelector('.apply-queue-position')?.innerText.includes('第 ${index} 个')`);
  await position(1);
  await run.shot("apply-queue");
  await app.click("我投了");
  await position(2);
  await app.click("先跳过");
  await position(3);
  await app.click({ css: ".apply-queue button", text: "结束" });
  await app.until("the summary", "document.querySelector('[data-testid=apply-summary]')?.innerText.includes('投了 1 个，跳过 1 个')");
  await app.click({ css: "[data-testid=apply-summary] button", text: "关闭" });
  await app.session.send("Emulation.clearDeviceMetricsOverride");
  const after = await app.js(count);
  if (after !== before + 1) throw new Error(`One was to be recorded: ${before} applications before, ${after} after`);
}

/** The terms are read without the model and saved with the application; the last day shows on today's page. */
export async function offerFromNotice(run) {
  const { app, model } = run;
  const asked = model.seen.requests;
  const now = new Date();
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3);
  await openPage(run, "tracker");
  await app.click(".tracker-view-header .secondary-button:has(.lucide-clipboard-paste)");
  await app.fill("[data-testid=mail-update-text]", `【${FOUND_JOB.company}】我们决定录用您为${FOUND_JOB.title}。月薪 25,000 元，15 薪。`
    + `工作地点：深圳。请于${day.getMonth() + 1}月${day.getDate()}日前回复。`);
  await app.click("[data-testid=notice-save]");
  const { offer } = await app.until("the saved offer", offered);
  const replyBy = day.toLocaleDateString("sv-SE");
  if (offer.salary !== 25_000 || offer.salaryMonths !== 15 || offer.city !== "深圳" || offer.replyBy !== replyBy) {
    throw new Error(`Other terms than in the notice: ${JSON.stringify(offer)}`);
  }
  await app.click("完成");
  await openPage(run, "today");
  await app.until("the day to answer on today's page", `[...document.querySelectorAll('[data-testid=today-view] .today-row')]
    .some((row) => row.innerText.includes(${JSON.stringify(FOUND_JOB.company)}) && row.innerText.includes('前要答复'))`);
  if (model.seen.requests !== asked) throw new Error("Reading the offer asked the model");
}
