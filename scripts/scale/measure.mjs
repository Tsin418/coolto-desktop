// node scripts/scale/measure.mjs <profile folder> <result.json> [only,only]
// Times what a person does in the local build on that profile. The profile is changed, so give it a copy.
// Build first (npm run desktop:build). Exports go to <profile>-exports.
import { mkdir, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import { launch } from "./launch.mjs";

const [profile, output, only] = process.argv.slice(2);
if (!profile || !output) throw new Error("usage: node scripts/scale/measure.mjs <profile> <result.json> [names]");
const exportsFolder = `${resolve(profile)}-exports`;
await mkdir(exportsFolder, { recursive: true });
const options = { env: { COOLTO_CHECK_DIALOG_FOLDER: exportsFolder } };
const wanted = only ? new Set(only.split(",")) : undefined;
const REPS = 5;
const results = {};
const record = (name, ms, freeze) => {
  const row = results[name] ??= { ms: [], freeze: [] };
  row.ms.push(Math.round(ms));
  row.freeze.push(Math.round(freeze));
};

/** In the page: time from the action until `ready` holds and the frame after it was painted. */
const HELPERS = `(() => {
  if (window.__scale) return true;
  let longest = 0;
  new PerformanceObserver((list) => { for (const e of list.getEntries()) longest = Math.max(longest, e.duration); })
    .observe({ entryTypes: ["longtask"] });
  const frame = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)));
  const button = (selector, text) => [...document.querySelectorAll(selector)]
    .find((e) => e.getClientRects().length && (!text || e.innerText.trim().startsWith(text) || e.getAttribute("aria-label") === text));
  window.__scale = {
    button, frame,
    async time(act, ready, limit = 60000) {
      longest = 0;
      const t0 = performance.now();
      await act();
      await frame();
      while (!ready()) {
        if (performance.now() - t0 > limit) throw new Error("not ready: " + ready);
        await frame();
      }
      await frame();
      const ms = performance.now() - t0;
      await new Promise((done) => setTimeout(done, 700));
      return { ms, freeze: longest };
    },
    set(field, value) {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value").set.call(field, value);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
    },
  };
  return true;
})()`;

/** In the main process: the longest time its event loop did not come around. */
const MAIN_MONITOR = `(() => {
  let last = performance.now(); globalThis.__gap = 0;
  setInterval(() => { const now = performance.now(); globalThis.__gap = Math.max(globalThis.__gap, now - last - 20); last = now; }, 20).unref();
  return true;
})()`;

async function start() {
  const session = await launch(profile, options);
  const { app, cdp, mainJs } = session;
  await mainJs(MAIN_MONITOR);
  const js = async (code) => {
    const response = await cdp.send("Runtime.evaluate",
      { expression: code, awaitPromise: true, returnByValue: true }, 120_000);
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? "evaluation failed");
    return response.result?.value;
  };
  await session.app.until("a loaded page", "document.readyState === 'complete'", 60_000);
  await js(HELPERS);
  const measure = async (name, act, ready) => {
    await mainJs("globalThis.__gap = 0");
    await js(HELPERS);
    const { ms, freeze } = await js(`window.__scale.time(async () => { ${act} }, () => ${ready})`);
    record(name, ms, Math.max(freeze, await mainJs("globalThis.__gap")));
  };
  return { ...session, app, js, measure };
}

const USABLE = `Boolean(document.querySelector('[data-nav=today]') && document.querySelector('.composer textarea, textarea'))`;
const has = (selector) => `Boolean(document.querySelector('${selector}'))`;
const shown = (selector, text) => `Boolean(window.__scale.button(${JSON.stringify(selector)}, ${JSON.stringify(text)}))`;
const press = (selector, text) => `window.__scale.button(${JSON.stringify(selector)}, ${JSON.stringify(text)}).click();`;

// First start: leave the first-run screen, so that the measured starts are ordinary ones.
{
  const session = await start();
  await session.app.until("a page", "document.body.innerText.length > 40", 60_000);
  await session.sleep(2000);
  if (/进去看看/u.test(await session.app.text())) await session.app.click("先不连接，进去看看");
  await session.sleep(8000);
  await session.close();
}
const seeded = (await (async () => {
  const session = await start();
  await session.app.until("usable", USABLE, 60_000);
  await session.sleep(1500);
  const count = await session.js("window.coolto.conversations.list().then((all) => all.filter((c) => c.messageCount > 1).length)");
  await session.close();
  return count > 0;
})());

if (!wanted || wanted.has("cold")) {
  for (let run = 0; run < REPS; run += 1) {
    const session = await launch(profile);
    const cdpJs = (code) => session.app.js(code);
    for (;;) {
      const ready = await cdpJs(`${USABLE}${seeded ? " && document.body.innerText.includes('第 1 问')" : ""}`).catch(() => false);
      if (ready) break;
      if (Date.now() - session.started > 60_000) throw new Error("never usable");
      await session.sleep(50);
    }
    // Usable also means the main process answers.
    await cdpJs("window.coolto.conversations.list().then(() => true)");
    record("cold start until usable", Date.now() - session.started, 0);
    await session.close();
  }
}

const session = await start();
const { app, js, measure, sleep } = session;
await app.until("usable", USABLE, 60_000);
await sleep(3000);
const nav = (view) => press(`[data-nav=${view}]`);
const tab = (text) => press(".main-workspace button", text);
const newChat = press("[data-testid=sidebar-new-chat]");
const PAGES = {
  today: has(".today-view .today-name, .today-view [data-testid=today-next-button]"),
  find_jobs: has("[data-testid=job-search-keyword]"),
  mine: seeded ? has(".job-repository-view .repository-asset-row")
    : `Boolean(document.querySelector('.job-repository-view')) && !document.body.innerText.includes('正在读取')`,
  tracker: seeded ? has(".tracker-board .tracker-card") : has(".tracker-board .tracker-column-empty"),
  materials: seeded ? has(".job-repository-view .repository-asset-row")
    : `Boolean(document.querySelector('.job-repository-view')) && !document.body.innerText.includes('正在读取')`,
};

async function step(name, run) {
  if (wanted && !wanted.has(name)) return;
  try { await run(); } catch (error) {
    console.error(`${name}: ${error.message.split("\n")[0]}`);
    await app.press("Escape").catch(() => undefined);
  }
}

await step("pages", async () => {
  for (let run = 0; run < REPS; run += 1) {
    await measure("page: chat (new)", `${nav("today")} await window.__scale.frame(); ${newChat}`, has(".composer textarea, textarea"));
    await measure("page: today", nav("today"), PAGES.today);
    await measure("page: find jobs (search)", nav("find_jobs"), `${PAGES.find_jobs} || ${has(".job-repository-view")}`);
    if (await js(has(".job-repository-view"))) await js(tab("搜索岗位"));
    await sleep(500);
    await measure("page: my jobs", tab("我的岗位"), PAGES.mine);
    await js(tab("搜索岗位"));
    await sleep(500);
    await measure("page: tracker", nav("tracker"), PAGES.tracker);
    await measure("page: materials (resumes)", nav("materials"), PAGES.materials);
  }
});

await step("chat", async () => {
  if (!seeded) return;
  for (let run = 0; run < REPS; run += 1) {
    await js(newChat);
    await sleep(800);
    await measure("open a chat of 300 messages",
      `window.__scale.button(".conversation-row", "长对话${run + 1} ").click();`,
      `document.querySelector('.main-workspace').textContent.includes('长对话${run + 1} 第 150 问')`);
  }
});

await step("filter", async () => {
  await js(nav("find_jobs"));
  await sleep(500);
  await js(tab("我的岗位"));
  await app.until("my jobs", PAGES.mine, 60_000);
  await sleep(1500);
  const field = `document.querySelector('.job-repository-view input')`;
  if (!seeded) return;
  for (let run = 0; run < REPS; run += 1) {
    await measure("type one character in the job filter", `window.__scale.set(${field}, "云")`,
      `[...document.querySelectorAll('.job-repository-view .repository-asset-row')].slice(0, 3).every((row) => row.textContent.includes('云'))`);
    await measure("clear the job filter", `window.__scale.set(${field}, "")`,
      `[...document.querySelectorAll('.job-repository-view .repository-asset-row')].slice(0, 3).some((row) => !row.textContent.includes('云'))`);
  }
});

await step("board", async () => {
  await js(nav("tracker"));
  await app.until("board", PAGES.tracker, 60_000);
  await sleep(1500);
  if (!seeded) return;
  for (let run = 0; run < REPS; run += 1) {
    // Moves the first card of the first status column on, through its menu.
    await js(`window.__card = document.querySelectorAll('.tracker-board .tracker-column')[1].querySelector('.tracker-card');
      window.__name = window.__card.querySelector('.tracker-card-heading').textContent;
      window.__card.querySelector('.tracker-status-trigger').click()`);
    await sleep(400);
    const choose = `window.__target = window.__card.querySelector('.tracker-status-popover button:not(.tracker-status-correct)'); window.__target.click();`;
    const moved = `(!window.__card.isConnected || window.__card.querySelector('.tracker-card-heading').textContent !== window.__name
      || Boolean(document.querySelector('.tracker-change-bar, .application-action-bar, [role=dialog]')))`;
    await measure("change a status on the board", choose, moved);
    await sleep(800);
    if (await js(has("[role=dialog] .primary-button"))) {
      await measure("confirm the status change", press("[role=dialog] .primary-button"), `!${has("[role=dialog]")}`);
    }
    await sleep(1200);
  }
});

await step("calendar", async () => {
  await js(nav("tracker"));
  await app.until("board", PAGES.tracker, 60_000);
  for (let run = 0; run < REPS; run += 1) {
    await js(tab("看板"));
    await sleep(600);
    await measure("open the calendar", tab("日历"), has(".tracker-calendar .calendar-day"));
    await measure("calendar: previous month",
      `window.__month = document.querySelector('.calendar-toolbar strong').textContent; ${press(".calendar-toolbar button", "上个月")}`,
      `document.querySelector('.calendar-toolbar strong').textContent !== window.__month`);
    await measure("calendar: next month",
      `window.__month = document.querySelector('.calendar-toolbar strong').textContent; ${press(".calendar-toolbar button", "下个月")}`,
      `document.querySelector('.calendar-toolbar strong').textContent !== window.__month`);
  }
  await js(tab("看板"));
});

await step("save", async () => {
  await js(nav("tracker"));
  await app.until("board", PAGES.tracker, 60_000);
  await sleep(1000);
  for (let run = 0; run < REPS; run += 1) {
    await measure("open the record form", press(".tracker-create-button", "记录投递"), has("[role=dialog] .tracker-form-grid input"));
    await js(`(() => { const [company, role] = document.querySelectorAll('[role=dialog] .tracker-form-grid input');
      window.__scale.set(company, "测速公司${Date.now() % 100000}-${run}"); window.__scale.set(role, "测速岗位"); })()`);
    await sleep(500);
    await measure("save an application", press("[role=dialog] button[type=submit], [role=dialog] .primary-button"), `!${has("[role=dialog]")}`);
    await sleep(1200);
  }
});

await step("today", async () => {
  await js(nav("today"));
  await app.until("today", PAGES.today, 60_000);
  for (let run = 0; run < REPS; run += 1) {
    await sleep(1500);
    await session.mainJs("globalThis.__gap = 0");
    await js(HELPERS);
    // The same reads the page does after every change on this computer.
    const { ms, freeze } = await js(`window.__scale.time(async () => { await Promise.all([
      (async () => { let cursor; do { const page = await window.coolto.applications.list({ limit: 500, ...(cursor ? { cursor } : {}) }); cursor = page.nextCursor; } while (cursor); })(),
      window.coolto.tracker.overview(), window.coolto.jobAssets.get(), window.coolto.aiProvider.get(),
      window.coolto.agentTasks.heldSubmissions(), window.coolto.tracker.mutedInterviews(),
      window.coolto.experiences.search({ status: "active", limit: 1 })]); }, () => true)`);
    record("today: read everything again", ms, Math.max(freeze, await session.mainJs("globalThis.__gap")));
  }
});

await step("apply", async () => {
  await js(nav("tracker"));
  await app.until("board", PAGES.tracker, 60_000);
  if (!seeded) return;
  for (let run = 0; run < REPS; run += 1) {
    await sleep(800);
    await measure("open the apply panel", press(".to-apply-main"),
      `Boolean(document.querySelector('[data-testid=apply-job-panel]')) && document.querySelector('[data-testid=apply-job-panel]').getAttribute('aria-busy') === 'false'`);
    await app.press("Escape");
    await app.until("closed", `!${has("[data-testid=apply-sheet]")}`);
  }
});

await step("export", async () => {
  await js(press(".user-menu-trigger"));
  await sleep(500);
  await js(press("button", "设置"));
  await app.until("settings", has("[data-settings-nav=privacy]"));
  await js(press("[data-settings-nav=privacy]"));
  await app.until("privacy", shown("button", "导出本机数据"));
  for (let run = 0; run < REPS; run += 1) {
    await rm(exportsFolder, { recursive: true, force: true });
    await mkdir(exportsFolder, { recursive: true });
    await js(press("button", "导出本机数据"));
    await app.until("form", has("input[name=passphrase]"));
    await js(`window.__scale.set(document.querySelector('input[name=passphrase]'), 'scale-measure-1234');
      window.__scale.set(document.querySelector('input[name=confirmation]'), 'scale-measure-1234')`);
    await sleep(300);
    await measure("export a backup (everything)", press(".privacy-data-dialog button[type=submit]"),
      has(".privacy-data-success"));
    await app.press("Escape");
    await app.until("closed", `!${has(".privacy-data-dialog")}`);
  }
});

await session.close();
await rm(exportsFolder, { recursive: true, force: true });
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const table = Object.fromEntries(Object.entries(results).map(([name, { ms, freeze }]) =>
  [name, { median: median(ms), worst: Math.max(...ms), freeze: Math.max(...freeze), ms }]));
await writeFile(output, JSON.stringify(table, null, 2));
console.table(Object.fromEntries(Object.entries(table).map(([name, { ms: _ms, ...row }]) => [name, row])));
