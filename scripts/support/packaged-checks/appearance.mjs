import { ASK, MAIL, REPLY } from "../packaged-mock-answers.mjs";
import * as fixtures from "../packaged-fixtures.mjs";
import { FOUND_JOB } from "../packaged-job-sites.mjs";
import { foreignChinese } from "./page-reading.mjs";

/** Every page and its tabs; labels depend on the language, places do not. */
const tab = (index) => `.page-tabs button:nth-of-type(${index})`;
const PAGES = [
  ["chat", "[data-testid=sidebar-new-chat]"], ["today", "[data-nav=today]"],
  ["job-search", "[data-nav=find_jobs]", tab(1)], ["jobs", "[data-nav=find_jobs]", tab(2)],
  ["applications", "[data-nav=tracker]"],
  ["resumes", "[data-nav=materials]", tab(1)], ["experiences", "[data-nav=materials]", tab(2)],
  ["profile", "[data-nav=materials]", tab(3)], ["answers", "[data-nav=materials]", tab(4)],
  ["files", "[data-nav=materials]", tab(5)],
];
const MENU = { theme: 1, language: 2, settings: 3 };
const LOOKS = [["en-US", "dark"], ["en-US", "light"], ["zh-CN", "dark"], ["zh-CN", "light"]];

/** Opens every main page and the settings in both languages and both themes. */
export async function mainPages(run) {
  const { app } = run;
  const own = await ownTexts(run);
  const foreign = [];
  let pages = 0;
  for (const [language, theme] of LOOKS) {
    await wear(app, language, theme);
    const look = async (name) => {
      pages += 1;
      await app.until(`${name} in ${language}`, "document.body.innerText.trim().length > 40");
      if (await app.js(dark) !== (theme === "dark")) throw new Error(`${name} is not ${theme}`);
      if (language !== "en-US") return;
      const runs = foreignChinese(await app.js(shown), own + await app.js(languageNames));
      if (runs.length) foreign.push(`${name}: ${runs.join(", ")}`);
      await run.shot(`${language}-${theme}-${name}`);
    };
    for (const [name, ...clicks] of PAGES) {
      for (const target of clicks) await app.click(target);
      await look(name);
    }
    await menu(app, "settings");
    await app.click("[data-settings-nav=general]");
    await app.click("[data-testid=settings-open-tasks]");
    await look("background-tasks");
    await menu(app, "settings");
    for (const section of await app.js("[...document.querySelectorAll('[data-settings-nav]')].map((item) => item.dataset.settingsNav)")) {
      await app.click(`[data-settings-nav=${section}]`);
      await look(`settings-${section}`);
    }
    await app.press("Escape");
    await app.until("closed settings", "!document.querySelector('[data-settings-shell]')");
  }
  if (foreign.length) throw new Error(`Chinese in English mode:\n${[...new Set(foreign)].join("\n")}`);
  return `${pages} views`;
}

async function wear(app, language, theme) {
  const root = "document.documentElement";
  if (await app.js(`${root}.lang`) !== language) await menu(app, "language");
  await app.until(`the language ${language}`, `${root}.lang === ${JSON.stringify(language)}`);
  if (await app.js(`${root}.classList.contains('dark')`) !== (theme === "dark")) {
    await menu(app, "theme");
    await app.click(".user-menu-trigger"); // This entry leaves the menu open.
  }
}

async function menu(app, entry) {
  await app.click(".user-menu-trigger");
  await app.click(`.user-menu > button:nth-of-type(${MENU[entry]})`);
}

/** Runs in the page: a dark page has a dark ground and light letters, in whatever notation. */
const dark = `(() => {
  const pen = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const light = (color) => {
    pen.fillStyle = color;
    pen.fillRect(0, 0, 1, 1);
    const [red, green, blue] = pen.getImageData(0, 0, 1, 1).data;
    return red + green + blue;
  };
  const style = getComputedStyle(document.querySelector('#app > *')); // It covers the body.
  return light(style.backgroundColor) < light(style.color);
})()`;

/** Runs in the page: its texts, and what a mouse or a screen reader would be told. */
const shown = `[document.body.innerText, ...[...document.querySelectorAll("[aria-label],[title],[placeholder]")]
  .filter((item) => item.getClientRects().length)
  .flatMap((item) => ["aria-label", "title", "placeholder"].map((name) => item.getAttribute(name) ?? ""))].join("\\n")`;

/** Runs in the page: the language switch calls each language what its speakers call it. */
const languageNames = "[...document.querySelectorAll('.settings-choice button[lang]')].map((item) => item.innerText).join()";

/** Everything the user wrote or imported stays in the user's language. */
async function ownTexts({ app }) {
  const data = await app.js(`(async () => {
    const api = window.coolto;
    const conversations = await api.conversations.list();
    const { items: applications } = await api.applications.list();
    return JSON.stringify([conversations, applications, await api.profile.get(), await api.jobAssets.get(),
      await api.experiences.search(), await api.resumeDrafts.list(), await api.library.list(), await api.answers.list(),
      ...await Promise.all(applications.map((item) => api.tracker.detail(item.id))),
      ...await Promise.all((await api.material.list()).map((item) => api.material.get(item.materialId)))]);
  })()`);
  return [data, JSON.stringify([ASK, REPLY, MAIL, fixtures, FOUND_JOB])].join("\n");
}
