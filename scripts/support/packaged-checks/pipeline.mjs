/** From a job found on this computer's stand-in of the job sites to its interview on today's page. */
import { FOUND_JOB, JOB_SITE_HOSTS } from "../packaged-job-sites.mjs";
import { openPage } from "./common.mjs";

const found = `window.coolto.jobAssets.get().then((assets) => assets.jds.find((job) => job.title === ${JSON.stringify(FOUND_JOB.title)}))`;
const application = `window.coolto.applications.list().then(({ items }) => items.find((item) => item.roleName === ${JSON.stringify(FOUND_JOB.title)}))`;
const shows = (selector, ...texts) => `${JSON.stringify(texts)}.every((text) => document.querySelector(${JSON.stringify(selector)})?.innerText.includes(text))`;

export async function searchAndSaveJob(run) {
  const { app } = run;
  await openPage(run, "find_jobs", "搜索岗位");
  await app.fill("[data-testid=job-search-keyword]", FOUND_JOB.keyword);
  await app.click("[data-testid=job-search-submit]");
  await app.click({ css: ".found-job-open", text: FOUND_JOB.title }, 60_000);
  await app.until("the full text of the job", shows("[data-testid=found-job-text]", FOUND_JOB.duty, FOUND_JOB.requirement));
  await app.click("[data-testid=found-job-save]");
  const job = await app.until("the saved job", found);
  if (job.company !== FOUND_JOB.company || !job.sourceUrl) throw new Error(`Saved without company or link: ${JSON.stringify(job)}`);
  const missing = JOB_SITE_HOSTS.filter((host) => !run.jobSites.seen.hosts.has(host));
  if (missing.length) throw new Error(`The search did not ask the stand-in for ${missing.join(", ")}`);
}

/** The panel records what was really sent: this job and the chosen resume or file, frozen. */
export async function applyFromPanel(run) {
  const { app } = run;
  await app.click("[data-testid=found-job-apply]");
  await app.until("the panel of this job", shows("[data-testid=apply-sheet]", FOUND_JOB.title));
  await run.shot("apply-panel");
  await app.click("我投了");
  const saved = await app.until("the recorded application", application);
  const job = await app.js(found);
  if (saved.jdId !== job.id || !(saved.resumeId || saved.resumeFileId) || !saved.resumeContentHashSnapshot) {
    throw new Error(`The application lacks its job or resume: ${JSON.stringify(saved)}`);
  }
  await app.until("the closed panel", "!document.querySelector('[data-testid=apply-sheet]')");
}

/** A pasted message becomes an interview without the model. */
export async function interviewFromNotice(run) {
  const { app, model } = run;
  const asked = model.seen.requests;
  const now = new Date();
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3, 14, 0);
  // The panel left the new application open over the page.
  await app.press("Escape");
  await openPage(run, "tracker");
  await app.click(".tracker-view-header .secondary-button:has(.lucide-clipboard-paste)");
  await app.fill("[data-testid=mail-update-text]", `【${FOUND_JOB.company}】您好，邀请您 ${day.getMonth() + 1} 月 ${day.getDate()} 日 14:00 参加`
    + `${FOUND_JOB.title}岗位的视频面试，会议链接 https://meeting.example.com/j/88110`);
  await app.click("[data-testid=notice-save]");
  const interview = await app.until("the interview of the notice", `${application}.then((item) =>
    item && window.coolto.tracker.detail(item.id)).then((detail) => detail?.interviews[0])`);
  if (new Date(interview.scheduledAt).getTime() !== day.getTime() || !interview.locationOrLink?.includes("/j/88110")) {
    throw new Error(`Another time or place than in the notice: ${JSON.stringify(interview)}`);
  }
  await app.click("完成");
  if (model.seen.requests !== asked) throw new Error("Reading the notice asked the model");
}

export async function interviewOnToday(run) {
  const { app } = run;
  await openPage(run, "today");
  await app.until("the interview on today's page", `[...document.querySelectorAll('[data-testid=today-view] .today-interview')]
    .some((row) => row.innerText.includes(${JSON.stringify(FOUND_JOB.title)}) && row.innerText.includes('14:00'))`);
}

export async function saveCommonAnswer(run) {
  const { app } = run;
  const answer = { question: "打包检查：最快什么时候到岗？", answer: "收到录用通知后两周内可以到岗。" };
  await openPage(run, "materials", "常用回答");
  await app.click("新增回答");
  await app.fill(".answer-editor input[name=question]", answer.question);
  await app.fill(".answer-editor textarea[name=answer]", answer.answer);
  await app.click(".answer-editor-actions .primary-button");
  await app.until("the closed editor", "!document.querySelector('.answer-editor')");
  const saved = await app.js("window.coolto.answers.list()");
  if (!saved.some((item) => item.question === answer.question && item.answer === answer.answer)) {
    throw new Error(`Not saved: ${JSON.stringify(saved)}`);
  }
  await app.until("the answer on the page", shows("[data-testid=common-answers-pane]", answer.question, answer.answer));
}
