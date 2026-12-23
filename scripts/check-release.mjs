#!/usr/bin/env node
/**
 * Says whether this commit can be released, before anything is built: the version is higher than
 * the last published one, package-lock.json and the tag agree with it, and CHANGELOG.md describes it.
 *
 *   node scripts/check-release.mjs     on your computer, against the tags of your copy (git fetch --tags)
 *
 * In win-release.yml and mac-release.yml it asks GitHub (GH_TOKEN, GITHUB_REPOSITORY, GITHUB_SHA).
 */
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

import { assertReleasable, published } from "./support/github-releases.mjs";
import { lastPublished } from "./support/release-version.mjs";
import { draftPlan } from "./upload-draft-release.mjs";

const root = resolve(import.meta.dirname, "..");
const { GITHUB_REPOSITORY: repository, GITHUB_SHA, GITHUB_REF_TYPE, GITHUB_REF_NAME } = process.env;
try {
  const commit = repository ? GITHUB_SHA : git("rev-parse", "HEAD").trim();
  const { releases, tags } = repository ? published(repository) : { releases: [], tags: localTags() };
  const ref = GITHUB_REF_TYPE === "tag" ? GITHUB_REF_NAME : undefined;
  const { version } = await assertReleasable(root, { releases, tags, commit, ref });
  draftPlan(releases, `v${version}`, commit);
  const before = lastPublished(releases, tags.filter((tag) => tag.name !== `v${version}`));
  console.log(`v${version} can be released${before ? `; the last published version is ${before}` : ""}.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

function localTags() {
  return git("for-each-ref", "refs/tags", "--format=%(refname:short) %(objectname) %(*objectname)").split("\n").filter(Boolean)
    .map((line) => { const [name, own, target] = line.split(" "); return { name, commit: { sha: target || own } }; });
}

function git(...args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  if (result.error || result.status !== 0) throw new Error(`git ${args[0]} failed: ${result.error?.message ?? result.stderr}`);
  return result.stdout;
}
