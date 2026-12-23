import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// The first release of a new maintainer: every slip has to be named before anything is built.
interface Release { tag_name: string; draft: boolean; body?: string; target_commitish?: string }
interface Tag { name: string; commit: { sha: string } }
interface Facts { version: string; lockVersion: string; changelog: string; releases: Release[]; tags: Tag[]; commit: string; ref?: string }
interface VersionRules {
  compareVersions(left: string, right: string): number;
  nextVersion(version: string): string;
  lastPublished(releases: Release[], tags: Tag[]): string | undefined;
  changelogSection(changelog: string, version: string): string | undefined;
  releaseProblems(facts: Facts): string[];
}
interface Notes {
  newNotes(changelog: string, version: string, commit: string): string;
  withFiles(notes: string, system: "win" | "mac", files: string[]): Promise<string>;
  missingSystems(notes: string): string[];
  commitOf(release: Release): string | undefined;
}
const load = (path: string): Promise<unknown> => import(new URL(path, import.meta.url).href);
const { changelogSection, compareVersions, lastPublished, nextVersion, releaseProblems } = await load("../scripts/support/release-version.mjs") as VersionRules;
const { commitOf, missingSystems, newNotes, withFiles } = await load("../scripts/support/release-notes.mjs") as Notes;

const CHANGELOG = "# 更新记录\r\n\r\n## [未发布]\r\n\r\n## [0.2.0] - 2027-01-02\r\n\r\n### 新增\r\n\r\n- 一项\r\n\r\n## [0.1.27] - 2026-10-19\r\n\r\n- 旧的\r\n";
const good: Facts = {
  version: "0.2.0", lockVersion: "0.2.0", changelog: CHANGELOG, commit: "abc",
  releases: [{ tag_name: "v0.1.27", draft: false }], tags: [{ name: "v0.1.27", commit: { sha: "old" } }],
};

test("a prepared version can be released, by hand or by its tag", () => {
  assert.deepEqual(releaseProblems(good), []);
  assert.deepEqual(releaseProblems({ ...good, ref: "v0.2.0", tags: [...good.tags, { name: "v0.2.0", commit: { sha: "abc" } }] }), []);
  assert.deepEqual(releaseProblems({ ...good, releases: [], tags: [] }), [], "the first release of a fork");
});

test("a version that is not higher than the last published one is refused with the way out", () => {
  for (const version of ["0.1.27", "0.1.26", "0.0.99"]) {
    const [problem, ...rest] = releaseProblems({ ...good, version, lockVersion: version, changelog: `## [${version}]\n\n- text` });
    assert.match(problem!, new RegExp(`${version.replaceAll(".", "\\.")} is not higher than the last published one, v0\\.1\\.27`, "u"));
    assert.match(problem!, /npm version <new version> --no-git-tag-version/u);
    assert.deepEqual(rest, []);
  }
  // A tag without a release counts as well: apps may have been built from it.
  assert.match(releaseProblems({ ...good, releases: [], tags: [{ name: "v0.3.0", commit: { sha: "x" } }] })[0]!, /v0\.3\.0/u);
  assert.equal(lastPublished([{ tag_name: "v0.9.0", draft: true }, { tag_name: "v0.1.9", draft: false }, { tag_name: "nightly", draft: false }], [{ name: "v0.1.10", commit: { sha: "x" } }]), "v0.1.10");
});

test("every other slip is named, all at once", () => {
  const problems = releaseProblems({ ...good, lockVersion: "0.1.27", changelog: "## [未发布]\n\n- text\n", ref: "v0.2.1", tags: [{ name: "v0.2.0", commit: { sha: "other" } }] });
  assert.equal(problems.length, 4);
  assert.match(problems[0]!, /package-lock\.json says 0\.1\.27/u);
  assert.match(problems[1]!, /tag v0\.2\.0 already exists on another commit, other/u);
  assert.match(problems[2]!, /tag v0\.2\.1 does not match the version 0\.2\.0/u);
  assert.match(problems[3]!, /no text under a heading "## \[0\.2\.0\]/u);
  assert.match(releaseProblems({ ...good, version: "0.2.0-beta.1" })[0]!, /not three numbers/u);
});

test("versions compare by number, and the changelog gives the text of one version only", () => {
  assert.ok(compareVersions("0.1.10", "v0.1.9") > 0);
  assert.equal(compareVersions("v0.2.0", "0.2.0"), 0);
  assert.equal(nextVersion("0.1.27"), "0.1.28");
  assert.equal(changelogSection(CHANGELOG, "0.2.0"), "### 新增\n\n- 一项");
  assert.equal(changelogSection(CHANGELOG, "0.1.2"), undefined);
  assert.equal(changelogSection("## [0.2.0]\n\n## [0.1.0]\n- old", "0.2.0"), undefined, "an empty section is no text");
});

test("the draft says which system is missing and keeps what a person wrote", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "coolto-notes-"));
  t.after(() => rm(directory, { recursive: true, force: true, maxRetries: 5 }));
  const files = ["Coolto-0.2.0-x64.exe", "Coolto-0.2.0-x64.dmg", "Coolto-0.2.0-arm64.dmg", "latest.yml"].map((name) => join(directory, name));
  for (const file of files) await writeFile(file, "bytes");
  const draft = newNotes(CHANGELOG, "0.2.0", "abc123");
  assert.match(draft, /^### 新增/u);
  assert.deepEqual(missingSystems(draft), ["Windows", "macOS"]);
  const windows = await withFiles(`我写的话\n\n${draft}`, "win", files);
  assert.deepEqual(missingSystems(windows), ["macOS"]);
  const both = await withFiles(await withFiles(windows, "mac", files), "win", files);
  assert.deepEqual(missingSystems(both), []);
  assert.match(both, /^我写的话/u);
  assert.equal(both.match(/Coolto-0\.2\.0-x64\.exe/gu)?.length, 1, "a second run replaces its own part");
  assert.equal(both.match(/`277089d91c0bdf4f2e6862ba7e4a07605119431f5d13f726dd352b06f1b206a9`/gu)?.length, 3, "SHA-256 of every download");
  assert.equal(commitOf({ tag_name: "v0.2.0", draft: true, target_commitish: "main", body: both }), "abc123");
  assert.equal(commitOf({ tag_name: "v0.2.0", draft: true, target_commitish: "def" }), "def");
});

test("both release workflows check the version before they build", async () => {
  for (const name of ["win-release", "mac-release"]) {
    const text = await readFile(`.github/workflows/${name}.yml`, "utf8");
    assert.ok(text.indexOf("scripts/check-release.mjs") > 0, name);
    assert.ok(text.indexOf("scripts/check-release.mjs") < text.indexOf("npm ci"), name);
    assert.match(text, /tags:\r?\n\s+- "v\[0-9\]\+\.\[0-9\]\+\.\[0-9\]\+"/u, name);
  }
});
