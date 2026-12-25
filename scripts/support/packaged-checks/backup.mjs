import { writeFile } from "node:fs/promises";
import { join } from "node:path";

import { closeSettings, openSettings, savedFile, says } from "./common.mjs";
import { countDifferences } from "./page-reading.mjs";
import { skipTour } from "./start.mjs";

const PASSPHRASE = "packaged-check-passphrase";

/** Runs in the page: how much of each kind is stored. The app adds and removes empty chats by itself. */
export const stored = `(async () => {
  const api = window.coolto;
  const conversations = (await api.conversations.list()).filter((item) => item.messageCount);
  const { items: applications } = await api.applications.list();
  const details = await Promise.all(applications.map((item) => api.tracker.detail(item.id)));
  const assets = await api.jobAssets.get();
  const sum = (pick) => details.reduce((count, item) => count + pick(item).length, 0);
  return {
    experiences: (await api.experiences.search()).items.length, materials: (await api.material.list()).length,
    drafts: (await api.resumeDrafts.list()).length, resumes: (await api.library.list()).length,
    jobs: assets.jds.length, conversations: conversations.length, applications: applications.length,
    answers: (await api.answers?.list() ?? []).length,
    interviews: sum((item) => item.interviews), reminders: sum((item) => item.reminders),
  };
})()`;

/** Moves to "another computer": export, clear everything, restore, and nothing may be missing. */
export async function exportData(run) {
  const { app } = run;
  run.before = await app.js(stored);
  const empty = Object.keys(run.before).filter((kind) => !run.before[kind]);
  if (empty.length) throw new Error(`Nothing to export of: ${empty.join(", ")}`);
  await openSettings(run, "privacy");
  await app.click("导出本机数据");
  for (const field of ["passphrase", "confirmation"]) await app.fill(`input[name=${field}]`, PASSPHRASE);
  await app.click("导出数据");
  await app.until("the finished export", says("已导出到"), 60_000);
  run.backup = await savedFile(run, ".json");
  const text = run.backup.bytes.toString("utf8");
  if (/陈晓岚|820ms/u.test(text)) throw new Error("The export is readable without its password");
  await app.click("完成");
  return `${Object.entries(run.before).map(([kind, count]) => `${count} ${kind}`).join(", ")}; ${Math.round(run.backup.bytes.length / 1024)} KB`;
}

export async function clearData(run) {
  const { app } = run;
  await app.click("清除本机数据");
  await app.js("window.beforeReload = true");
  await app.click("再次确认清除");
  await app.replaced(60_000);
  await app.useChinese();
  await skipTour(run);
  const left = Object.entries(await app.js(stored)).filter(([, count]) => count);
  if (left.length) throw new Error(`Still there after clearing: ${JSON.stringify(left)}`);
  if (await app.js("window.coolto.aiProvider.get().then((view) => view.hasApiKey)")) throw new Error("The API key is still saved");
}

export async function restoreData(run) {
  const { app, dialogs } = run;
  await writeFile(join(dialogs, run.backup.name), run.backup.bytes);
  await openSettings(run, "privacy");
  await app.click("从导出文件恢复");
  await app.click("选择导出文件");
  await app.fill("input[name=passphrase]", PASSPHRASE);
  await app.click("查看内容");
  await app.click("恢复", 60_000);
  await app.until("the finished restore", says("恢复完成"), 60_000);
  await run.shot("restored");
  await app.js("window.beforeReload = true");
  await app.click("完成");
  await app.replaced(60_000);
  const lost = countDifferences(run.before, await app.js(stored));
  if (lost.length) throw new Error(`Not the same after the restore: ${lost.join(", ")}`);
  if (await app.js("Boolean(document.querySelector('.onboarding-workspace, [data-settings-shell]'))")) await closeSettings(run);
  return "the same counts";
}
