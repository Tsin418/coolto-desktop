import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { ASK, MAIL } from "../packaged-mock-answers.mjs";
import { COMPANY } from "../packaged-fixtures.mjs";
import { approve, ask, CARD, openPage, savedFile } from "./common.mjs";
import { localMinute, nextMinute } from "./page-reading.mjs";

const detail = "window.coolto.applications.list().then(({ items: [item] }) => window.coolto.tracker.detail(item.id))";
/** An application; the cards of the first column are jobs that were not applied for. */
const CARD_ON_BOARD = ".tracker-card[draggable]";
const REMINDER = "打包检查：准备面试";

/** The application names the job and the resume that were really used, and freezes the resume. */
export async function recordApplication(run) {
  const { app } = run;
  await openPage(run, "tracker");
  // The card of a saved job has a button with the same words.
  await app.click(".tracker-view-header .primary-button");
  for (const [button, text] of [["jd", COMPANY], ["file", "后端开发工程师"]]) {
    await app.click(`.tracker-form-field:has(.tracker-form-add-${button}) .dialog-select-trigger`);
    await app.click({ css: ".dialog-select-option", text });
  }
  await app.click(".tracker-create-dialog .primary-button");
  const saved = await app.until("the saved application", "window.coolto.applications.list().then(({ items: [item] }) => item)");
  if (saved.companyName !== COMPANY || !saved.jdId || !saved.resumeId || !saved.resumeContentHashSnapshot) {
    throw new Error(`The application lacks its job or resume: ${JSON.stringify(saved)}`);
  }
  await app.until("the card on the board", `document.querySelector('${CARD_ON_BOARD}')?.innerText.includes(${JSON.stringify(COMPANY)})`);
}

export async function interviewFromMail(run) {
  const { app } = run;
  await app.click("[data-testid=sidebar-new-chat]");
  await ask(run, ASK.mail, CARD);
  await run.shot("mail-approval");
  await approve(run);
  const interview = await app.until("the interview", `${detail}.then((found) => found.interviews[0])`);
  if (new Date(interview.scheduledAt).getTime() !== new Date(MAIL.startsAt).getTime()) {
    throw new Error(`The mail says ${MAIL.startsAt}, saved was ${interview.scheduledAt}`);
  }
  if (interview.locationOrLink !== MAIL.link || interview.interviewer !== MAIL.interviewer) {
    throw new Error(`Another place or interviewer than in the mail: ${JSON.stringify(interview)}`);
  }
  return MAIL.timeQuote;
}

/** Set for the next minute, so that the app has to notice by itself that it is due. */
export async function setReminder(run) {
  const { app } = run;
  await openPage(run, "tracker");
  await app.click(`${CARD_ON_BOARD} .tracker-card-open`);
  await app.click("日程");
  await app.click("添加提醒");
  await app.fill(".tracker-child-editor input[maxlength='240']", REMINDER);
  run.reminderDue = nextMinute(new Date());
  await app.setValue(".tracker-child-editor input[type=datetime-local]", localMinute(run.reminderDue));
  await app.click(".tracker-child-editor .primary-button");
  const saved = await app.until("the reminder", `${detail}.then((found) => found.reminders[0])`);
  if (Date.parse(saved.remindAt) !== run.reminderDue.getTime()) {
    throw new Error(`Set for ${run.reminderDue.toISOString()}, saved was ${saved.remindAt}`);
  }
  return `due ${localMinute(run.reminderDue).slice(11)}`;
}

export async function calendarFile(run) {
  await run.app.click(".interview-calendar-trigger");
  await run.app.click("保存日历文件（.ics）");
  const { name, bytes } = await savedFile(run, ".ics");
  const text = bytes.toString("utf8").replace(/\r\n[ \t]/gu, "");
  for (const wanted of [/^BEGIN:VCALENDAR\r\n/u, new RegExp(`^DTSTART[^:\r\n]*:${MAIL.stamp}Z?\r$`, "mu"),
    new RegExp(`^SUMMARY[^\r\n]*${COMPANY}`, "mu"), /^END:VEVENT\r$/mu]) {
    if (!wanted.test(text)) throw new Error(`${name} lacks ${wanted}:\n${text}`);
  }
  return name;
}

/**
 * A build machine may show no notifications at all, so it counts that the app created one.
 * The app looks every 15 seconds and writes that into its own log, without the reminder's text.
 */
export async function reminderDue({ profile, reminderDue: due }) {
  const deadline = due.getTime() + 45_000;
  for (;;) {
    const log = await readFile(join(profile, "diagnostics", "events.jsonl"), "utf8").catch(() => "");
    // The last piece is empty, or a line the app is still writing.
    const events = log.split("\n").slice(0, -1).filter(Boolean).map((line) => JSON.parse(line))
      .filter((event) => event.action === "reminder");
    if (events.length) {
      const late = Math.round((Date.parse(events[0].at) - due.getTime()) / 1000);
      if (late < 0) throw new Error(`The reminder came ${-late} seconds early`);
      return `created ${late}s after the time, system: ${events[1]?.phase ?? "no answer"}`;
    }
    if (Date.now() > deadline) throw new Error(`No notification was created for ${due.toISOString()}. Log:\n${log}`);
    await sleep(500);
  }
}
