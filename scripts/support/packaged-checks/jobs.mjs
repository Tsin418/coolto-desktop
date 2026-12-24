import { ASK } from "../packaged-mock-answers.mjs";
import { COMPANY, HAND_JOB } from "../packaged-fixtures.mjs";
import { approve, ask, CARD, openPage } from "./common.mjs";

const savedJob = (company) => `window.coolto.jobAssets.get().then((assets) =>
  assets.jds.find((job) => job.company === ${JSON.stringify(company)}))`;

export async function jobByHand(run) {
  const { app } = run;
  await openPage(run, "find_jobs", "我的岗位");
  await app.click("添加岗位");
  await app.fill(".tracker-create-dialog textarea", HAND_JOB.text);
  await app.fill(".jd-form-grid label:nth-child(1) input", HAND_JOB.title);
  await app.fill(".jd-form-grid label:nth-child(2) input", HAND_JOB.company);
  await app.click("保存");
  const job = await app.until("the saved job", savedJob(HAND_JOB.company));
  await app.until("the closed form", "!document.querySelector('.tracker-create-dialog')");
  await app.until("the job in the list", `document.querySelector(".job-repository-view")?.innerText.includes(${JSON.stringify(HAND_JOB.title)})`);
  if (job.title !== HAND_JOB.title) throw new Error(`Saved under another title: ${job.title}`);
}

export async function jobFromText(run) {
  await run.app.click("[data-testid=sidebar-new-chat]");
  await ask(run, ASK.job, CARD);
  await approve(run);
  await run.app.until("the saved job", savedJob(COMPANY));
}

/** The report quotes the imported experiences; the host refuses quotes that are not in them. */
export async function matchReport(run) {
  const { app } = run;
  await ask(run, ASK.match, "Boolean(document.querySelector('.match-report-card'))");
  await app.until("the end of the answer", "!document.querySelector('[data-testid=chat-composer-stop]')", 30_000);
  const card = await app.js("document.querySelector('.match-report-card').innerText");
  for (const text of [COMPANY, "有 Kafka 经历", "有 MySQL 经历"]) {
    if (!card.includes(text)) throw new Error(`The report does not show "${text}": ${card}`);
  }
  await app.click(".match-card-open-area");
  await app.until("the opened report", "document.querySelector('.match-report-panel')?.innerText.includes('Kafka')");
  return `score ${card.match(/\d+/u)?.[0]}`;
}
