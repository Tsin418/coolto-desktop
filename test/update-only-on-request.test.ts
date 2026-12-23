import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

import { ElectronUpdateService } from "../src/desktop/main/update/electron-update-service.js";
import { updateFeedOverride } from "../src/desktop/main/update/update-feed-override.js";
import { checkFailureEvent, hasInstallerFor, isNewerVersion } from "../src/desktop/main/update/update-problem.js";
import type { UpdateDriver, UpdateDriverEventMap } from "../src/desktop/main/update/update-types.js";
import { RELEASES_URL } from "../src/desktop/renderer/src/updates/release-page.js";
import { nextUpdateStep, updateNote } from "../src/desktop/renderer/src/updates/update-presentation.js";

// Coolto is a local app: it asks GitHub for a new version only when the user clicks, and
// checking, downloading and installing are three separate clicks.

class RecordingDriver implements UpdateDriver {
  public autoDownload = true;
  public autoInstallOnAppQuit = true;
  public forceDevUpdateConfig = false;
  public readonly calls: string[] = [];
  public answer: () => Promise<unknown> = async () => undefined;
  readonly #handlers = new Map<string, (payload: never) => void>();
  public setFeedURL(): void {}
  public checkForUpdates(): Promise<unknown> { this.calls.push("check"); return this.answer(); }
  public async downloadUpdate(): Promise<void> { this.calls.push("download"); }
  public quitAndInstall(): void { this.calls.push("install"); }
  public on<Event extends keyof UpdateDriverEventMap>(event: Event, listener: UpdateDriverEventMap[Event]): void {
    this.#handlers.set(event, listener as (payload: never) => void);
  }
  public emit(event: keyof UpdateDriverEventMap, payload?: unknown): void { this.#handlers.get(event)?.(payload as never); }
}

const FILES = {
  win32: [{ url: "Coolto-0.2.0-x64.exe", sha512: "hash" }],
  darwin: [{ url: "Coolto-0.2.0-mac.zip", sha512: "hash" }, { url: "Coolto-0.2.0-arm64-mac.zip", sha512: "hash" }],
};

function createService(platform: "win32" | "darwin", staged: string[] = []) {
  const driver = new RecordingDriver();
  const service = new ElectronUpdateService(driver, {
    feedUrl: "", currentVersion: () => "0.1.0", isPackaged: true, platform,
    exePath: () => "/Applications/Coolto.app/Contents/MacOS/Coolto", stagingRoot: "unused",
    quit: () => { driver.calls.push("quit"); },
    download: async (input) => { staged.push(input.files[0]!.url); throw new Error("stop here"); },
  });
  service.init();
  return { driver, service };
}

for (const platform of ["win32", "darwin"] as const) {
  test(`${platform}: starting the app asks nothing, and a found version waits for a click`, async () => {
    const staged: string[] = [];
    const { driver, service } = createService(platform, staged);
    await service.checkPendingInstall();
    assert.deepEqual(driver.calls, []);
    assert.equal(driver.autoDownload, false);
    assert.equal(driver.autoInstallOnAppQuit, false, "quitting must not install a downloaded version");

    driver.emit("update-available", { version: "0.2.0", files: FILES[platform] });
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(service.getState().phase, "available");
    assert.deepEqual([driver.calls, staged], [[], []], "finding a version must not download it");

    await service.download();
    assert.equal(driver.calls.length + staged.length, 1);
  });

  test(`${platform}: a release without a package for this system is named, not offered`, async () => {
    const { driver, service } = createService(platform);
    driver.emit("update-available", { version: "0.2.0", files: [{ url: "Coolto-0.2.0.AppImage", sha512: "hash" }] });
    const state = service.getState();
    assert.deepEqual([state.phase, state.problem, state.updateVersion], ["error", "no-installer", "0.2.0"]);
    await service.download();
    assert.deepEqual(driver.calls, []);
  });
}

test("a build that never checks does not claim to be the latest version", async () => {
  const { driver, service } = createService("win32");
  driver.answer = async () => null; // electron-updater in an app run from source
  await service.checkForUpdates();
  assert.equal(service.getState().problem, "unsupported");

  const { driver: packed, service: local } = createService("win32");
  packed.answer = async () => { throw Object.assign(
    new Error("ENOENT: no such file or directory, open 'C:\\Coolto\\resources\\app-update.yml'"), { code: "ENOENT" }); };
  await local.checkForUpdates();
  assert.equal(local.getState().problem, "unsupported");
});

/** Runs electron-updater's own GitHub provider against canned answers. */
async function askGitHub(answers: Record<string, string | Error>): Promise<unknown> {
  const require = createRequire(import.meta.url);
  const { GitHubProvider } = require("electron-updater/out/providers/GitHubProvider.js");
  const { HttpError } = createRequire(require.resolve("electron-updater"))("builder-util-runtime");
  const executor = { request: async (options: { path: string }) => {
    const found = Object.entries(answers).find(([path]) => options.path.split("?")[0]!.endsWith(path))?.[1];
    if (found instanceof Error) throw found;
    if (found === undefined) throw new HttpError(404, "Not Found");
    return found;
  } };
  const provider = new GitHubProvider({ provider: "github", owner: "o", repo: "r" },
    { channel: null, allowPrerelease: false, currentVersion: { raw: "0.1.27" }, fullChangelog: false },
    { platform: "win32", executor });
  return provider.getLatestVersion().then(() => undefined, (error: unknown) => error);
}

const RELEASE_PAGE = {
  "/releases.atom": `<feed><entry><title>v0.1.27</title><link href="https://github.com/o/r/releases/tag/v0.1.27"/><content>x</content></entry></feed>`,
  "/releases/latest": JSON.stringify({ tag_name: "v0.1.27" }),
};

test("a GitHub release without installers is no new version for the same version, and named for an older one", async () => {
  const error = await askGitHub(RELEASE_PAGE);
  assert.equal((error as { code?: string }).code, "ERR_UPDATER_CHANNEL_FILE_NOT_FOUND");
  assert.deepEqual(checkFailureEvent(error, "0.1.27"), { type: "not-available" });
  assert.deepEqual(checkFailureEvent(error, "0.2.0"), { type: "not-available" });
  const older = checkFailureEvent(error, "0.1.26");
  assert.equal(older.type === "error" && older.problem, "no-installer");
  assert.equal(older.type === "error" && older.version, "0.1.27");
});

test("no connection is told apart from other failures", async () => {
  for (const code of ["ERR_INTERNET_DISCONNECTED", "ERR_NAME_NOT_RESOLVED", "ERR_PROXY_CONNECTION_FAILED"]) {
    const first = await askGitHub({ "/releases.atom": new Error(`net::${code}`) });
    const second = await askGitHub({ ...RELEASE_PAGE, "/releases/latest": new Error(`net::${code}`) });
    for (const error of [first, second]) {
      const event = checkFailureEvent(error, "0.1.0");
      assert.equal(event.type === "error" && event.problem, "offline", code);
    }
  }
  const refused = Object.assign(new TypeError("fetch failed"),
    { cause: Object.assign(new Error("connect"), { code: "ECONNREFUSED" }) });
  assert.equal((checkFailureEvent(refused, "0.1.0") as { problem?: string }).problem, "offline");
  const missing = await askGitHub({});
  assert.equal((checkFailureEvent(missing, "0.1.0") as { problem?: string }).problem, undefined);
});

test("GitHub's limit for one address is no fault of the connection or the app", () => {
  // As electron-updater reports it: from the release page, from latest.yml, and the app's own download.
  const wrapped = Object.assign(new Error('Unable to find latest version on GitHub (https://github.com/o/r/releases/latest), '
    + 'please ensure a production release exists: HttpError: 429 Too Many Requests\n"method: GET"'), { code: "ERR_UPDATER_LATEST_VERSION_NOT_FOUND" });
  const direct = Object.assign(new Error("403 Forbidden"), { code: "HTTP_ERROR_403" });
  for (const error of [wrapped, direct, new Error("下载失败：HTTP 429")]) {
    assert.equal((checkFailureEvent(error, "0.1.0") as { problem?: string }).problem, "refused", error.message);
  }
  const broken = Object.assign(new Error("502 Bad Gateway"), { code: "HTTP_ERROR_502" });
  assert.equal((checkFailureEvent(broken, "0.1.0") as { problem?: string }).problem, undefined);
});

test("versions compare by number", () => {
  assert.equal(isNewerVersion("v0.1.10", "0.1.9"), true);
  assert.equal(isNewerVersion("0.1.27", "0.1.27"), false);
  assert.equal(isNewerVersion("0.1.27", "0.2.0"), false);
  assert.equal(isNewerVersion("nightly", "0.1.0"), false);
  assert.equal(hasInstallerFor("linux", FILES.win32), false);
});

test("only a feed on this computer can replace the release page of a packaged app", () => {
  assert.equal(updateFeedOverride("http://127.0.0.1:8099", true), "http://127.0.0.1:8099");
  assert.equal(updateFeedOverride("https://feed.example/", true), "");
  assert.equal(updateFeedOverride("https://feed.example/", false), "https://feed.example/");
  assert.equal(updateFeedOverride(undefined, true), "");
});

test("the menu offers one step at a time and words every outcome", () => {
  const state = {
    phase: "idle", currentVersion: "0.1.0", updateVersion: null, percent: null,
    message: null, errorStage: null, problem: null,
  } as const;
  assert.equal(nextUpdateStep(state).action, "check");
  assert.equal(nextUpdateStep({ ...state, phase: "checking" }).action, undefined);
  assert.equal(nextUpdateStep({ ...state, phase: "available", updateVersion: "0.2.0" }).action, "download");
  assert.equal(nextUpdateStep({ ...state, phase: "downloading", updateVersion: "0.2.0" }).action, undefined);
  assert.equal(nextUpdateStep({ ...state, phase: "downloaded", updateVersion: "0.2.0" }).action, "install");
  const failed = { ...state, phase: "error", errorStage: "install", updateVersion: "0.2.0" } as const;
  assert.equal(nextUpdateStep(failed).action, "download", "a failed download starts again without a new check");
  assert.equal(nextUpdateStep({ ...failed, errorStage: "check" }).action, "check");
  assert.equal(nextUpdateStep({ ...failed, problem: "checksum" }).action, "check", "the release itself may have been corrected");
  assert.equal(nextUpdateStep({ ...failed, updateVersion: null }).action, "check", "a recovered update must be found again");
  const notes = (["offline", "refused", "no-installer", "unsupported", "checksum", "interrupted", null] as const)
    .map((problem) => updateNote({ ...failed, problem })?.label);
  assert.equal(new Set(notes).size, 7);
  assert.ok(notes.every(Boolean));
});

test("the updater, the menu link and package.json name one repository", () => {
  const publish = /^publish:\n(?: {2}.+\n)+/mu.exec(readFileSync("electron-builder.yml", "utf8").replaceAll("\r\n", "\n"))?.[0] ?? "";
  const field = (name: string) => new RegExp(`^ {2}${name}: (.+)$`, "mu").exec(publish)?.[1];
  assert.equal(field("provider"), "github");
  assert.equal(RELEASES_URL, `https://github.com/${field("owner")}/${field("repo")}/releases`);
  const { repository } = JSON.parse(readFileSync("package.json", "utf8")) as { repository: { url: string } };
  assert.equal(repository.url, `git+https://github.com/${field("owner")}/${field("repo")}.git`);
});
