#!/usr/bin/env node
/**
 * Uses a packaged Coolto the way a person would and fails when something does not work: from the
 * first start over an imported resume, jobs, a tailored PDF, an application with its interview and
 * reminder, the built-in browser, a table of applications and an accepted offer, to a backup that is restored after everything was cleared.
 * Also that data is encrypted and survives a restart, and that no request leaves this computer.
 *
 *   node scripts/verify-packaged-features.mjs <app> [--unprotected] [--shots <folder>] [--keep]
 *
 * <app> is win-unpacked or Coolto.app. --unprotected: a package of `npm run package:*:local`,
 * which has no native module. Needs no secrets: the model is a local stand-in, and the data
 * lives in a temporary folder. --keep leaves that folder for a look at it.
 */
import { access, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { packagedPaths, startPackagedApp } from "./support/packaged-app.mjs";
import { EDUCATION_LINE, PROJECT_LINES, startFormSite, WORK_LINES, writeFixtures } from "./support/packaged-fixtures.mjs";
import { ASK, REPLY } from "./support/packaged-mock-answers.mjs";
import { MOCK_KEY, startMockModel } from "./support/packaged-mock-model.mjs";
import { startJobSites } from "./support/packaged-job-sites.mjs";
import { keepStartMenuShortcut } from "./support/start-menu-shortcut.mjs";
import { mainPages } from "./support/packaged-checks/appearance.mjs";
import { nothingCovers } from "./support/packaged-checks/covered.mjs";
import { calendarFile, interviewFromMail, recordApplication, reminderDue, setReminder } from "./support/packaged-checks/applications.mjs";
import { cardAfterReload, cardAfterRestart } from "./support/packaged-checks/approvals.mjs";
import { clearData, exportData, restoreData, stored } from "./support/packaged-checks/backup.mjs";
import { fillForm } from "./support/packaged-checks/browser.mjs";
import { noPageErrors, noPlainText, nothingLeft } from "./support/packaged-checks/closing.mjs";
import { ask, openLastChat, says } from "./support/packaged-checks/common.mjs";
import { importFile, recognizeImage } from "./support/packaged-checks/imports.mjs";
import { jobByHand, jobFromText, matchReport } from "./support/packaged-checks/jobs.mjs";
import { fillWindow } from "./support/packaged-checks/fill-pad.mjs";
import { acceptOffer, applicationsFromSheet, mailboxDialog, modelUsage } from "./support/packaged-checks/mainline.mjs";
import { applyFromPanel, interviewFromNotice, interviewOnToday, saveCommonAnswer, searchAndSaveJob } from "./support/packaged-checks/pipeline.mjs";
import { applyOneAfterAnother, offerFromNotice } from "./support/packaged-checks/queue-offer.mjs";
import { exportBelowStandard, exportResume, generateResume, resumeFonts, saveResume } from "./support/packaged-checks/resumes.mjs";
import { appOpens, bundledFiles, nativeModule, saveProvider, skipTour, updateCheck } from "./support/packaged-checks/start.mjs";

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { unprotected: { type: "boolean" }, shots: { type: "string" }, keep: { type: "boolean" } },
});
if (!positionals[0]) throw new Error("Usage: verify-packaged-features <app> [--unprotected] [--shots <folder>] [--keep]");
const appPath = resolve(positionals[0]);
const shots = resolve(options.shots ?? join("dist-electron", "packaged-check"));
const paths = packagedPaths(appPath);
await access(paths.executable);
// Pictures of an earlier run would only confuse.
await rm(shots, { recursive: true, force: true });
await mkdir(shots, { recursive: true });

const work = await mkdtemp(join(tmpdir(), "coolto-packaged-check-"));
const dialogs = join(work, "saved-files");
await mkdir(dialogs);
/** What the checks share. `app` is the running one, `problems` are page errors of the one before. */
const run = {
  options, paths, dialogs, start, app: undefined, problems: [],
  profile: join(work, "profile"),
  netLogs: [join(work, "net-1.json"), join(work, "net-2.json")],
  model: await startMockModel(),
  site: await startFormSite(),
  jobSites: await startJobSites(),
  shotPath: (name) => join(shots, `${name}.png`),
  shot: (name) => run.app.shot(run.shotPath(name)),
};
const restoreShortcut = await keepStartMenuShortcut();
const passed = [];
let current = "start";

try {
  const files = await writeFixtures(work);
  await check("bundled files", bundledFiles);
  await check("app opens", appOpens);
  await check("tour can be skipped", skipTour);
  await check("AI provider saved", saveProvider);
  await check("chat answers", () => ask(run, ASK.hello, says(REPLY.hello)));
  await check("PDF import", () => importFile(run, "pdf", files.pdf, [...WORK_LINES, EDUCATION_LINE]));
  await check("DOCX import", () => importFile(run, "docx", files.docx, PROJECT_LINES));
  await check("image OCR", () => recognizeImage(run, files.image));
  await check("job added by hand", jobByHand);
  await check("job from pasted text", jobFromText);
  await check("match report", matchReport);
  await check("resume generation", generateResume);
  await check("resume fonts", resumeFonts);
  await check("resume PDF", exportResume);
  await check("resume saved to the library", saveResume);
  await check("resume below the standard", exportBelowStandard);
  await check("application", recordApplication);
  await check("interview from a mail", interviewFromMail);
  await check("reminder set", setReminder);
  await check("calendar file", calendarFile);
  await check("form in the built-in browser", fillForm);
  await check("job found and saved", searchAndSaveJob);
  await check("application from the panel", applyFromPanel);
  await check("interview from a pasted notice", interviewFromNotice);
  await check("interview on today's page", interviewOnToday);
  await check("common answer saved", saveCommonAnswer);
  await check("fill window", fillWindow);
  await check("jobs applied for one after another", applyOneAfterAnother);
  await check("no button under a notice", nothingCovers);
  await check("offer from a pasted notice", offerFromNotice);
  await check("applications from a pasted table", applicationsFromSheet);
  await check("wrap-up after an accepted offer", acceptOffer);
  await check("mailbox dialog", mailboxDialog);
  await check("model usage", modelUsage);
  await check("native module", nativeModule);
  await check("update check", updateCheck);
  // These come while the reminder is still ahead.
  await check("both languages and themes", mainPages);
  await check("waiting card after a reload", cardAfterReload);
  await check("reminder comes due", reminderDue);
  await check("quit", quit);
  await check("storage is encrypted", noPlainText);
  await check("data survives a restart", dataAfterRestart);
  await check("waiting card after a restart", cardAfterRestart);
  await check("chat after a restart", async () => {
    await ask(run, ASK.again, says(REPLY.again));
    if (!run.model.seen.keys.has(MOCK_KEY)) throw new Error("The saved API key was not used after the restart");
  });
  await check("export of all data", exportData);
  await check("clearing all data", clearData);
  await check("restore of the export", restoreData);
  await check("no errors in the page", noPageErrors);
  await check("quit again", quit);
  await check("no request leaves this computer", nothingLeft);
  console.log(`\nAll ${passed.length} checks passed. Screenshots: ${shots}`);
} catch (error) {
  process.exitCode = 1;
  const { app, model } = run;
  console.error(`\nFAILED: ${current}\n${error.stack ?? error}`);
  console.error(`\n--- page ---\n${await app?.text().catch(() => "(not reachable)")}`);
  console.error(`\n--- windows ---\n${(await app?.windows().catch(() => []))?.join("\n")}`);
  await app?.shot(join(shots, `failed-${slug(current)}.png`)).catch(() => undefined);
  if (app?.problems.length) console.error(`\n--- errors in the page ---\n${app.problems.slice(-12).join("\n")}`);
  console.error(`\n--- model ---\n${model.seen.notes.slice(-12).join("\n")}`);
  await writeFile(join(shots, "model-requests.json"), JSON.stringify(model.seen.messages, null, 1));
  if (model.seen.workspace) console.error(JSON.stringify(model.seen.workspace, null, 1).slice(0, 4000));
  console.error(`\n--- output of the app ---\n${app?.output().slice(-6000) ?? "(not started)"}`);
} finally {
  run.app?.kill();
  await restoreShortcut();
  await run.model.close();
  await run.site.close();
  await run.jobSites.close();
  await writeFile(join(shots, "app-output.txt"), run.app?.output() ?? "");
  if (options.keep) console.log(`Kept: ${work}`);
  else await rm(work, { recursive: true, force: true, maxRetries: 20, retryDelay: 300 }).catch((error) =>
    console.error(`Could not remove ${work}: ${error.message}`));
}

async function check(name, action) {
  current = name;
  const started = Date.now();
  const detail = await action(run);
  passed.push(name);
  console.log(`ok  ${name} (${((Date.now() - started) / 1000).toFixed(1)}s)${detail ? ` - ${detail}` : ""}`);
  if (run.app?.running()) await run.shot(`${String(passed.length).padStart(2, "0")}-${slug(name)}`);
}

function start(index) {
  return startPackagedApp({
    appPath, profile: run.profile, netLog: run.netLogs[index],
    hostRules: run.jobSites.rules, args: run.jobSites.args,
    env: {
      COOLTO_CHECK_DIALOG_FOLDER: dialogs,
      // electron-updater keeps downloads in the user's own cache folder, whatever the profile is.
      ...(process.platform === "win32" ? { LOCALAPPDATA: join(work, "local-app-data") } : {}),
    },
  });
}

async function quit() {
  run.before = await run.app.js(stored).catch(() => undefined) ?? run.before;
  const detail = await run.app.quit();
  run.problems.push(...run.app.problems);
  return detail;
}

async function dataAfterRestart() {
  run.model.seen.keys.clear();
  run.app = await start(1);
  await openLastChat(run);
  if (await run.app.js("Boolean(document.querySelector('.onboarding-workspace'))")) throw new Error("The tour came back");
  const counts = await run.app.js(stored);
  if (JSON.stringify(counts) !== JSON.stringify(run.before)) {
    throw new Error(`Before the restart ${JSON.stringify(run.before)}, after it ${JSON.stringify(counts)}`);
  }
  return Object.entries(counts).map(([kind, count]) => `${count} ${kind}`).join(", ");
}

function slug(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/gu, "-");
}
