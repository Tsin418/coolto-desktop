#!/usr/bin/env node
/**
 * Puts the installers in dist-electron on a draft GitHub Release named v<package version>.
 * A draft is visible to maintainers only and is not offered by "check for updates"; a person
 * looks at it and publishes it by hand. Run by win-release.yml and mac-release.yml:
 *
 *   GH_TOKEN=... GITHUB_REPOSITORY=owner/repo GITHUB_SHA=... node scripts/upload-draft-release.mjs win|mac
 */
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { releaseFiles } from "./support/release-files.mjs";

const root = resolve(import.meta.dirname, "..");

/** What to do with the releases that already carry this tag. */
export function draftPlan(releases, tag, commit) {
  const matching = releases.filter((release) => release.tag_name === tag);
  if (matching.some((release) => !release.draft)) {
    throw new Error(`${tag} is already published. Raise "version" in package.json (and package-lock.json) and run again.`);
  }
  if (!matching.length) return "create";
  if (matching.length > 1) throw new Error(`There are ${matching.length} drafts named ${tag}. Delete them and run again.`);
  if (matching[0].target_commitish !== commit) {
    throw new Error(`The draft ${tag} belongs to commit ${matching[0].target_commitish}, this is ${commit}. `
      + "Delete the draft, or run the other workflow from the same commit.");
  }
  return "upload";
}

async function main() {
  const system = process.argv[2];
  const { GITHUB_REPOSITORY: repository, GITHUB_SHA: commit, GH_TOKEN: token } = process.env;
  if (!["win", "mac"].includes(system)) throw new Error("Usage: upload-draft-release <win|mac>");
  if (!repository || !commit || !token) throw new Error("GITHUB_REPOSITORY, GITHUB_SHA and GH_TOKEN are required");

  const { version } = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  const files = await releaseFiles(join(root, "dist-electron"), system, version);
  const tag = `v${version}`;
  const releases = JSON.parse(gh(["api", `repos/${repository}/releases?per_page=100`]));
  if (draftPlan(releases, tag, commit) === "create") {
    gh(["release", "create", tag, "--repo", repository, "--draft", "--target", commit,
      "--title", `Coolto ${version}`, "--generate-notes"]);
  }
  gh(["release", "upload", tag, ...files, "--repo", repository, "--clobber"]);
  console.log(`Draft ${tag} now holds:\n${files.map((file) => `  ${file}`).join("\n")}`);
  console.log(`Check it and publish it by hand: https://github.com/${repository}/releases`);
}

function gh(args) {
  const result = spawnSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 32 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`gh ${args.slice(0, 3).join(" ")} failed (${result.status})`);
  return result.stdout;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
