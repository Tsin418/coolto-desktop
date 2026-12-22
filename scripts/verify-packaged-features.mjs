#!/usr/bin/env node
/**
 * Uses a packaged Coolto the way a person would and fails when something does not work:
 * tour, AI provider, chat, PDF, DOCX, image OCR, a generated résumé with the bundled fonts,
 * encrypted storage across a restart, and no request to any other computer.
 *
 *   node scripts/verify-packaged-features.mjs <app> [--unprotected] [--shots <folder>] [--keep]
 *
 * <app> is win-unpacked or Coolto.app. --unprotected: a package of `npm run package:*:local`,
 * which has no native module. Needs no secrets: the model is a local stand-in, and the data
 * lives in a temporary folder. --keep leaves that folder for a look at it.
 */
import { access, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";

import { packagedPaths, READY_MARKER, requestedHosts, startPackagedApp } from "./support/packaged-app.mjs";
import { DOCX_MARK, EDUCATION_LINE, OCR_WORDS, PDF_MARK, PERSON, PHONE, PROJECT_LINES, WORK_LINES, writeFixtures } from "./support/packaged-fixtures.mjs";
import { ASK, MOCK_KEY, MOCK_MODEL, REPLY, startMockModel } from "./support/packaged-mock-model.mjs";

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { unprotected: { type: "boolean" }, shots: { type: "string" }, keep: { type: "boolean" } },
});
if (!positionals[0]) throw new Error("Usage: verify-packaged-features <app> [--unprotected] [--shots <folder>] [--keep]");
const appPath = resolve(positionals[0]);
const shots = resolve(options.shots ?? join("dist-electron", "packaged-check"));
const paths = packagedPaths(appPath);
await access(paths.executable);
await mkdir(shots, { recursive: true });

/** Runs in the page: how much of each kind is stored. */
const stored = `Promise.all([
  window.coolto.experiences.search(), window.coolto.material.list(),
  window.coolto.resumeDrafts.list(), window.coolto.conversations.list(),
]).then(([experiences, materials, drafts, conversations]) => ({
  experiences: experiences.items.length, materials: materials.length,
  drafts: drafts.length, conversations: conversations.length }))`;

const work = await mkdtemp(join(tmpdir(), "coolto-packaged-check-"));
const profile = join(work, "profile");
const netLogs = [join(work, "net-1.json"), join(work, "net-2.json")];
const model = await startMockModel();
const passed = [];
let app;
let current = "start";

try {
  const files = await writeFixtures(work);
  await check("bundled files", bundledFiles);
  await check("app opens", async () => {
    app = await start(0);
    await app.until("the first page", "document.body.innerText.length > 40", 30_000);
    if (!options.unprotected && !app.output().includes(READY_MARKER)) {
      throw new Error("The encrypted main bundle did not report that it started through the native module");
    }
    if (!/[a-z]{4}/u.test(await app.text())) throw new Error("An English system should get English texts");
    await app.useChinese();
    return options.unprotected ? "unprotected package" : "started through the native module";
  });
  await check("tour can be skipped", async () => {
    await app.click("跳过引导", 30_000);
    await app.click("跳过并进入首页");
    await app.until("the start page", "!document.querySelector('.onboarding-workspace')");
  });
  await check("AI provider saved", saveProvider);
  await check("chat answers", () => ask(ASK.hello, `document.body.innerText.includes(${JSON.stringify(REPLY.hello)})`));
  await check("PDF import", () => importFile("pdf", files.pdf, [...WORK_LINES, EDUCATION_LINE]));
  await check("DOCX import", () => importFile("docx", files.docx, PROJECT_LINES));
  await check("image OCR", () => recognizeImage(files.image));
  await check("resume generation", generateResume);
  await check("resume fonts", resumeFonts);
  await check("native module", nativeModule);
  await check("update check", updateCheck);
  await check("quit", () => app.quit());
  await check("storage is encrypted", noPlainText);
  await check("data survives a restart", async () => {
    model.seen.keys.clear();
    app = await start(1);
    await app.until("the start page", "Boolean(document.querySelector('[data-testid=chat-composer-input]'))", 30_000);
    if (await app.js("Boolean(document.querySelector('.onboarding-workspace'))")) throw new Error("The tour came back");
    const counts = await app.js(stored);
    if (counts.experiences !== 3 || counts.materials < 1 || counts.drafts < 1 || counts.conversations < 1) {
      throw new Error(`Data is missing after the restart: ${JSON.stringify(counts)}`);
    }
    await ask(ASK.again, `document.body.innerText.includes(${JSON.stringify(REPLY.again)})`);
    if (!model.seen.keys.has(MOCK_KEY)) throw new Error("The saved API key was not used after the restart");
    return JSON.stringify(counts);
  });
  await check("quit again", () => app.quit());
  await check("no request leaves this computer", async () => {
    const [first, second] = (await Promise.all(netLogs.map(requestedHosts)))
      .map((hosts) => hosts.filter((host) => !/^127\.0\.0\.1(?::\d+)?$/u.test(host)));
    // The one click on "check for updates" was made in the first run.
    const asked = options.unprotected ? [] : ["github.com"];
    if (first.join() !== asked.join() || second.length) {
      throw new Error(`Hosts asked for: ${first.join(", ") || "none"}; after the restart: ${second.join(", ") || "none"}. `
        + `Expected: ${asked.join(", ") || "none"}; after the restart: none`);
    }
    if (model.seen.unexpected.length) throw new Error(`Unexpected model requests: ${model.seen.unexpected.join(", ")}`);
  });
  console.log(`\nAll ${passed.length} checks passed. Screenshots: ${shots}`);
} catch (error) {
  process.exitCode = 1;
  console.error(`\nFAILED: ${current}\n${error.stack ?? error}`);
  console.error(`\n--- page ---\n${await app?.text().catch(() => "(not reachable)")}`);
  await app?.shot(join(shots, `failed-${slug(current)}.png`)).catch(() => undefined);
  console.error(`\n--- model ---\n${model.seen.notes.slice(-12).join("\n")}`);
  await writeFile(join(shots, "model-requests.json"), JSON.stringify(model.seen.messages, null, 1));
  if (model.seen.workspace) console.error(JSON.stringify(model.seen.workspace, null, 1).slice(0, 4000));
  console.error(`\n--- output of the app ---\n${app?.output().slice(-6000) ?? "(not started)"}`);
} finally {
  app?.kill();
  await model.close();
  await writeFile(join(shots, "app-output.txt"), app?.output() ?? "");
  if (options.keep) console.log(`Kept: ${work}`);
  else await rm(work, { recursive: true, force: true, maxRetries: 20, retryDelay: 300 }).catch((error) =>
    console.error(`Could not remove ${work}: ${error.message}`));
}

async function check(name, run) {
  current = name;
  const started = Date.now();
  const detail = await run();
  passed.push(name);
  console.log(`ok  ${name} (${((Date.now() - started) / 1000).toFixed(1)}s)${detail ? ` - ${detail}` : ""}`);
  if (app?.running()) await app.shot(join(shots, `${String(passed.length).padStart(2, "0")}-${slug(name)}.png`));
}

function start(index) {
  return startPackagedApp({
    appPath, profile, netLog: netLogs[index],
    // electron-updater keeps downloads in the user's own cache folder, whatever the profile is.
    env: process.platform === "win32" ? { LOCALAPPDATA: join(work, "local-app-data") } : {},
  });
}

function slug(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/gu, "-");
}

async function bundledFiles() {
  const wanted = ["material-ocr/eng.traineddata", "material-ocr/chi_sim.traineddata",
    "licenses/LICENSE.txt", "licenses/THIRD_PARTY_NOTICES.md", "licenses/third_party"];
  if (!options.unprotected) wanted.push("native/coolto-core.node", "app-update.yml");
  const missing = [];
  for (const name of wanted) await access(join(paths.resources, name)).catch(() => missing.push(name));
  if (missing.length) throw new Error(`Missing in ${paths.resources}: ${missing.join(", ")}`);
}

async function saveProvider() {
  await app.click(".user-menu-trigger");
  await app.click("设置");
  if (!await app.js("Boolean(document.querySelector('input[name=llm-base-url]'))")) await app.click("AI 接口");
  await app.fill("input[name=llm-base-url]", model.baseUrl);
  await app.fill("input[name=llm-model]", MOCK_MODEL);
  await app.fill("input[name=llm-api-key]", MOCK_KEY);
  await app.click("测试连接");
  await app.until("a successful connection test",
    "document.querySelector('[data-testid=ai-provider-test-result]')?.classList.contains('is-ok')");
  await app.click("保存 AI 接口");
  await app.until("the saved provider", "window.coolto.aiProvider.get().then((view) => view.hasApiKey)");
  await app.shot(join(shots, "ai-provider.png"));
  await app.session.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await app.until("closed settings", "!document.querySelector('input[name=llm-base-url]')");
}

async function ask(text, answered, timeoutMs = 60_000) {
  await app.until("a free composer", "!document.querySelector('[data-testid=chat-composer-stop]')", 30_000);
  await app.fill("[data-testid=chat-composer-input]", text);
  await app.click("[data-testid=chat-composer-send]");
  await app.until(`an answer to: ${text.split("\n")[0]}`, answered, timeoutMs);
}

/** Accepts the card the app shows before it writes anything, and waits until it is done. */
async function approve() {
  await app.until("the end of the answer", "!document.querySelector('[data-testid=chat-composer-stop]')", 30_000);
  await app.click("[data-testid=approval-accept]", 30_000);
  await app.until("the accepted card to finish", "!document.querySelector('[data-testid=approval-card]')", 60_000);
}

async function importFile(kind, path, lines) {
  await app.chooseFile("[data-testid=chat-composer-file]", path);
  await app.until("the attachment", "Boolean(document.querySelector('[data-testid=chat-composer-attachment]'))");
  await ask(ASK[kind], "Boolean(document.querySelector('[data-testid=approval-accept]'))");
  const lost = lines.filter((line) => !plain(model.seen.parsed[kind] ?? "").includes(plain(line)));
  if (lost.length) {
    throw new Error(`${lost.length} of ${lines.length} sentences were not read from ${path}.\nRead: ${model.seen.parsed[kind]?.slice(0, 1500)}`);
  }
  await app.shot(join(shots, `${kind}-approval.png`));
  await approve();
  const mark = kind === "pdf" ? PDF_MARK : DOCX_MARK;
  await app.until(`the experience ${mark}`,
    `window.coolto.experiences.search().then((found) => JSON.stringify(found).includes(${JSON.stringify(mark)}))`);
  return `${lines.length} sentences`;
}

async function recognizeImage(path) {
  await app.click("材料库");
  await app.dropFile(".material-library-view", path);
  await app.until("the picture in the library", "window.coolto.material.list().then((items) => items.length === 1)");
  // Recognition starts by itself after the import.
  const text = await app.until("recognized text",
    `window.coolto.material.list().then(([item]) => window.coolto.material.get(item.materialId)).then((item) => {
      if (item.status === "failed") throw new Error("OCR failed: " + item.lastError);
      return item.previewText;
    })`, 120_000);
  const missing = OCR_WORDS.filter((word) => !plain(text).includes(word));
  if (missing.length) throw new Error(`Not recognized: ${missing.join(", ")}. Read: ${text}`);
  await app.until("the recognized text on the page",
    `document.body.innerText.replace(/\\s+/gu, "").includes(${JSON.stringify(plain(text))})`);
  return text.replace(/\s+/gu, " ").trim();
}

async function generateResume() {
  await app.click("[data-testid=sidebar-new-chat]");
  await ask(ASK.job, "Boolean(document.querySelector('[data-testid=approval-accept]'))");
  await approve();
  await ask(ASK.resume, "window.coolto.resumeDrafts.list().then((items) => items.length > 0)", 120_000);
  await app.until("the end of the generation", "!document.querySelector('[data-testid=chat-composer-stop]')", 120_000);
  const draft = await app.js(`window.coolto.resumeDrafts.list().then(([item]) => window.coolto.resumeDrafts.get(item.artifactId))
    .then((item) => ({ pages: item.compileResult.pageCount, usage: item.compileResult.usageRatio,
      ready: item.generationReadiness.ready, text: JSON.stringify(item.structure) }))`);
  if (draft.pages !== 1) throw new Error(`The résumé has ${draft.pages} pages`);
  if (!draft.text.includes("820ms") || !draft.text.includes("5 万 QPS")) throw new Error("The résumé lacks facts from the imported files");
  return `1 page, ${Math.round(draft.usage * 100)}% used, ready: ${draft.ready}`;
}

async function resumeFonts() {
  await app.until("the résumé page", "Boolean(document.querySelector('.artifact-panel [class*=resume]'))");
  const fonts = await app.js(`document.fonts.ready.then(() => [...document.fonts]
    .filter((font) => /Liberation Serif|Noto Serif SC/u.test(font.family))
    .map((font) => font.family.replaceAll('"', '') + ": " + font.status))`);
  for (const family of ["Liberation Serif", "Noto Serif SC"]) {
    if (!fonts.some((font) => font === `${family}: loaded`)) throw new Error(`${family} is not loaded: ${fonts.join(", ")}`);
  }
  return fonts.join(", ");
}

async function nativeModule() {
  const calendar = JSON.stringify(await app.js("window.coolto.calendar.status()"));
  if (options.unprotected) {
    if (!app.output().includes("unprotected package")) throw new Error("An unprotected package must say so in its log");
  } else if (process.platform === "darwin" && /unavailable|"supported":false/u.test(calendar)) {
    throw new Error(`The native calendar is not reachable: ${calendar}`);
  }
  return `calendar ${calendar}`;
}

/** The answer depends on the network, which is cut here: the app has to say so plainly. */
async function updateCheck() {
  await app.click(".user-menu-trigger");
  await app.click(".update-menu-row");
  const state = await app.until("an answer to the update check",
    "window.coolto.updates.getState().then((state) => state.phase === 'error' && state)", 30_000);
  const expected = options.unprotected ? "unsupported" : "offline";
  if (state.problem !== expected) throw new Error(`Expected the problem "${expected}": ${JSON.stringify(state)}`);
  const note = await app.until("a note in the menu", "document.querySelector('.update-menu-note')?.innerText");
  await app.shot(join(shots, "update-note.png"));
  await app.click(".user-menu-trigger");
  return note;
}

async function noPlainText() {
  const secrets = [MOCK_KEY, PERSON, PHONE, PDF_MARK, DOCX_MARK, "820ms"];
  const needles = secrets.flatMap((text) => [Buffer.from(text, "utf8"), Buffer.from(text, "utf16le")]);
  let count = 0;
  const leaks = [];
  for (const entry of await readdir(profile, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    if ((await stat(path)).size > 64 * 1024 * 1024) continue;
    count += 1;
    const bytes = await readFile(path);
    const found = needles.findIndex((needle) => bytes.includes(needle));
    if (found >= 0) leaks.push(`${relative(profile, path)} (${secrets[Math.floor(found / 2)].slice(0, 4)}...)`);
  }
  if (count < 10) throw new Error(`Only ${count} files in the profile`);
  if (leaks.length) throw new Error(`Readable user data in:\n${leaks.join("\n")}`);
  return `${count} files`;
}

function plain(text) {
  return text.replace(/\s+/gu, "");
}
