import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import test, { type TestContext } from "node:test";

interface ReleaseFiles { releaseFiles(directory: string, system: "win" | "mac", version: string): Promise<string[]> }
interface DraftRelease { draftPlan(releases: unknown[], tag: string, commit: string): "create" | "upload" }
const load = (path: string): Promise<unknown> => import(new URL(path, import.meta.url).href);
const { releaseFiles } = await load("../scripts/support/release-files.mjs") as ReleaseFiles;
const { draftPlan } = await load("../scripts/upload-draft-release.mjs") as DraftRelease;

const sha512 = (text: string) => createHash("sha512").update(text).digest("base64");

async function buildFolder(t: TestContext, feed: string, names: string[], version = "0.2.0"): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "coolto-release-"));
  t.after(() => rm(directory, { recursive: true, force: true, maxRetries: 5 }));
  for (const name of names) await writeFile(join(directory, name), name);
  await writeFile(join(directory, `${names[0]}.blockmap`), "map");
  await writeFile(join(directory, feed), [
    `version: ${version}`, "files:",
    ...names.flatMap((name) => [`  - url: ${name}`, `    sha512: ${sha512(name)}`]),
  ].join("\n"));
  return directory;
}

test("a release carries the feed, every file it names and the blockmaps", async (t) => {
  const directory = await buildFolder(t, "latest.yml", ["Coolto-0.2.0-x64.exe"]);
  assert.deepEqual((await releaseFiles(directory, "win", "0.2.0")).map((path) => basename(path)),
    ["latest.yml", "Coolto-0.2.0-x64.exe", "Coolto-0.2.0-x64.exe.blockmap"]);
  await assert.rejects(releaseFiles(directory, "win", "0.3.0"), /package\.json says 0\.3\.0/u);
  await writeFile(join(directory, "Coolto-0.2.0-x64.exe"), "another build");
  await assert.rejects(releaseFiles(directory, "win", "0.2.0"), /does not match the checksum/u);
});

test("a Mac release without one of the two architectures is refused", async (t) => {
  const all = ["Coolto-0.2.0-mac.zip", "Coolto-0.2.0-arm64-mac.zip", "Coolto-0.2.0-x64.dmg", "Coolto-0.2.0-arm64.dmg"];
  assert.equal((await releaseFiles(await buildFolder(t, "latest-mac.yml", all), "mac", "0.2.0")).length, 6);
  for (const missing of all) {
    const directory = await buildFolder(t, "latest-mac.yml", all.filter((name) => name !== missing));
    await assert.rejects(releaseFiles(directory, "mac", "0.2.0"), /names no file like/u, missing);
  }
});

test("installers only ever go to a draft of the same commit", () => {
  const draft = { tag_name: "v0.2.0", draft: true, target_commitish: "abc" };
  assert.equal(draftPlan([], "v0.2.0", "abc"), "create");
  assert.equal(draftPlan([{ tag_name: "v0.1.27", draft: false }], "v0.2.0", "abc"), "create");
  assert.equal(draftPlan([draft], "v0.2.0", "abc"), "upload");
  assert.throws(() => draftPlan([draft], "v0.2.0", "def"), /belongs to commit abc/u);
  assert.throws(() => draftPlan([{ ...draft, draft: false }], "v0.2.0", "abc"), /already published/u);
  assert.throws(() => draftPlan([draft, draft], "v0.2.0", "abc"), /2 drafts/u);
});

test("no workflow publishes a release or needs a secret of its own to build one", async () => {
  for (const name of ["win-release", "mac-release", "package-check"]) {
    const text = await readFile(`.github/workflows/${name}.yml`, "utf8");
    assert.doesNotMatch(text, /secrets\./u, name);
    assert.doesNotMatch(text, /--publish (?:always|onTag)|--draft=false/u, name);
  }
  assert.match(await readFile(".github/workflows/package-check.yml", "utf8"), /permissions:\r?\n {2}contents: read/u);
});

test("the local feed server answers like GitHub Releases", async (t) => {
  const directory = await buildFolder(t, "latest.yml", ["Coolto-0.2.0-x64.exe"]);
  const port = await new Promise<number>((resolve) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const { port: free } = probe.address() as { port: number };
      probe.close(() => resolve(free));
    });
  });
  const server = spawn(process.execPath, ["scripts/update-feed-server.mjs", directory, String(port)], { stdio: ["ignore", "pipe", "inherit"] });
  t.after(() => server.kill());
  await new Promise<void>((resolve) => server.stdout.once("data", () => resolve()));

  // electron-updater's own provider, pointed at this computer like app-update.yml would.
  const require = createRequire(import.meta.url);
  const { GitHubProvider } = require("electron-updater/out/providers/GitHubProvider.js");
  const executor = { request: async (options: { protocol: string; hostname: string; port: string; path: string }) => {
    const response = await fetch(`${options.protocol}//${options.hostname}:${options.port}${options.path}`);
    if (!response.ok) throw new Error(`HTTP ${response.status} ${options.path}`);
    return response.text();
  } };
  const provider = new GitHubProvider(
    { provider: "github", owner: "o", repo: "r", host: `127.0.0.1:${port}`, protocol: "http" },
    { channel: null, allowPrerelease: false, currentVersion: { raw: "0.1.0" }, fullChangelog: false },
    { platform: "win32", executor });
  const found = await provider.getLatestVersion();
  assert.equal(found.version, "0.2.0");
  const [file] = provider.resolveFiles(found);
  assert.equal(await (await fetch(file.url)).text(), "Coolto-0.2.0-x64.exe");
  assert.equal((await fetch(`http://127.0.0.1:${port}/latest.yml`)).status, 200);
  assert.equal((await fetch(`http://127.0.0.1:${port}/%2e%2e%2f%2e%2e%2fsecret`)).status, 403);
  assert.equal((await fetch(`http://127.0.0.1:${port}/o/r/releases/download/v9.9.9/latest.yml`)).status, 404);
});
