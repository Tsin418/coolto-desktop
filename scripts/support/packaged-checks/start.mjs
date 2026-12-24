import { access, readFile } from "node:fs/promises";
import { join } from "node:path";

import { READY_MARKER } from "../packaged-app.mjs";
import { MOCK_KEY, MOCK_MODEL } from "../packaged-mock-model.mjs";
import { checkRuntimeModules } from "../packaged-runtime-modules.mjs";
import { closeSettings, openSettings } from "./common.mjs";

export async function bundledFiles({ options, paths }) {
  const wanted = ["material-ocr/eng.traineddata", "material-ocr/chi_sim.traineddata",
    "licenses/LICENSE.txt", "licenses/THIRD_PARTY_NOTICES.md", "licenses/third_party"];
  if (!options.unprotected) wanted.push("native/coolto-core.node", "app-update.yml");
  const missing = [];
  for (const name of wanted) await access(join(paths.resources, name)).catch(() => missing.push(name));
  if (missing.length) throw new Error(`Missing in ${paths.resources}: ${missing.join(", ")}`);
  return checkRuntimeModules(paths);
}

/** Chromium writes the key of the encrypted data by itself only after this long. */
const LATE_KEY_MS = 9_000;

export async function appOpens(run) {
  const started = Date.now();
  run.app = await run.start(0);
  const { app, options } = run;
  await app.until("the first page", "document.body.innerText.length > 40", 30_000);
  const key = await firstStartKey(run.profile, Date.now() - started);
  if (!options.unprotected && !app.output().includes(READY_MARKER)) {
    throw new Error("The encrypted main bundle did not report that it started through the native module");
  }
  if (!/[a-z]{4}/u.test(await app.text())) throw new Error("An English system should get English texts");
  await app.useChinese();
  return `${options.unprotected ? "unprotected package" : "started through the native module"}; ${key}`;
}

/** A Coolto that is killed right after its first start must not lose the key to what it saved. */
export async function firstStartKey(profile, elapsedMs, platform = process.platform) {
  if (platform !== "win32") return "the key is in the keychain";
  const state = JSON.parse(await readFile(join(profile, "Local State"), "utf8").catch(() => "{}"));
  if (!state.os_crypt?.encrypted_key) {
    throw new Error("The key of the encrypted data is not on disk when the first page shows: a crash now would lose the data");
  }
  const seconds = (elapsedMs / 1_000).toFixed(1);
  return elapsedMs < LATE_KEY_MS ? `key on disk after ${seconds} s` : `key on disk, but only seen after ${seconds} s`;
}

/** Leaves what a first start shows. Earlier releases, which the upgrade check starts from, opened with a tour. */
export async function skipTour({ app }) {
  const way = await app.until("the first page or the tour",
    `["先不连接，进去看看", "跳过引导"].find((text) => [...document.querySelectorAll("button")].some((button) => button.innerText.trim() === text))`, 30_000);
  await app.click(way);
  if (way === "跳过引导") await app.click("跳过并进入首页");
  await app.until("the start page", "!document.querySelector('.onboarding-workspace')");
}

export async function saveProvider(run) {
  const { app, model } = run;
  await openSettings(run, "ai");
  const works = () => app.until("a successful connection test",
    "document.querySelector('[data-testid=ai-provider-test-result]')?.classList.contains('is-ok')");
  const inOneStep = await app.js("Boolean(document.querySelector('.ai-provider-advanced'))");
  if (inOneStep) await app.click(".ai-provider-advanced > summary");
  await app.fill("input[name=llm-base-url]", model.baseUrl);
  await app.fill("input[name=llm-api-key]", MOCK_KEY);
  if (inOneStep) {
    // The app finds the model by itself.
    await app.click(".ai-provider-actions .primary-button");
    await works();
    const { modelId } = await app.js("window.coolto.aiProvider.get()");
    if (modelId !== MOCK_MODEL) throw new Error(`The app chose the model ${modelId}`);
  } else {
    await app.fill("input[name=llm-model]", MOCK_MODEL);
    await app.click("测试连接");
    await works();
    await app.click("保存 AI 接口");
  }
  await app.until("the saved provider", "window.coolto.aiProvider.get().then((view) => view.hasApiKey)");
  await run.shot("ai-provider");
  await closeSettings(run);
}

export async function nativeModule({ app, options }) {
  const calendar = JSON.stringify(await app.js("window.coolto.calendar.status()"));
  if (options.unprotected) {
    if (!app.output().includes("unprotected package")) throw new Error("An unprotected package must say so in its log");
  } else if (process.platform === "darwin" && /unavailable|"supported":false/u.test(calendar)) {
    throw new Error(`The native calendar is not reachable: ${calendar}`);
  }
  return `calendar ${calendar}`;
}

/** The answer depends on the network, which is cut here: the app has to say so plainly. */
export async function updateCheck(run) {
  const { app, options } = run;
  await app.click(".user-menu-trigger");
  await app.click(".update-menu-row");
  const state = await app.until("an answer to the update check",
    "window.coolto.updates.getState().then((state) => state.phase === 'error' && state)", 30_000);
  const expected = options.unprotected ? "unsupported" : "offline";
  if (state.problem !== expected) throw new Error(`Expected the problem "${expected}": ${JSON.stringify(state)}`);
  const note = await app.until("a note in the menu", "document.querySelector('.update-menu-note')?.innerText");
  await run.shot("update-note");
  await app.click(".user-menu-trigger");
  return note;
}
