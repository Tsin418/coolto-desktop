#!/usr/bin/env node
/**
 * Puts the installers in dist-electron on a draft GitHub Release named v<package version>, with
 * the changelog, the checksums and how to open the app as its text. A draft is visible to
 * maintainers only and is not offered by "check for updates"; a person looks at it and publishes
 * it by hand. Run by win-release.yml and mac-release.yml:
 *
 *   GH_TOKEN=... GITHUB_REPOSITORY=owner/repo GITHUB_SHA=... node scripts/upload-draft-release.mjs win|mac
 */
import { appendFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { assertReleasable, gh, published } from "./support/github-releases.mjs";
import { releaseFiles } from "./support/release-files.mjs";
import { commitOf, missingSystems, newNotes, withFiles } from "./support/release-notes.mjs";

const root = resolve(import.meta.dirname, "..");

/** What to do with the releases that already carry this tag. */
export function draftPlan(releases, tag, commit) {
  const matching = releases.filter((release) => release.tag_name === tag);
  if (matching.some((release) => !release.draft)) {
    throw new Error(`${tag} is already published. Raise "version" in package.json (and package-lock.json) and run again.`);
  }
  if (!matching.length) return "create";
  if (matching.length > 1) throw new Error(`There are ${matching.length} drafts named ${tag}. Delete them and run again.`);
  if (commitOf(matching[0]) !== commit) {
    throw new Error(`The draft ${tag} belongs to commit ${commitOf(matching[0])}, this is ${commit}. `
      + "Delete the draft, or run the other workflow from the same commit.");
  }
  return "upload";
}

async function main() {
  const system = process.argv[2];
  const { GITHUB_REPOSITORY: repository, GITHUB_SHA: commit, GH_TOKEN: token } = process.env;
  if (!["win", "mac"].includes(system)) throw new Error("Usage: upload-draft-release <win|mac>");
  if (!repository || !commit || !token) throw new Error("GITHUB_REPOSITORY, GITHUB_SHA and GH_TOKEN are required");

  const { releases, tags } = published(repository);
  const { version, changelog } = await assertReleasable(root, { releases, tags, commit });
  const files = await releaseFiles(join(root, "dist-electron"), system, version);
  const tag = `v${version}`;
  const work = await mkdtemp(join(tmpdir(), "coolto-notes-"));
  try {
    const notesFile = join(work, "notes.md");
    let notes = releases.find((release) => release.tag_name === tag)?.body;
    if (draftPlan(releases, tag, commit) === "create") {
      notes = newNotes(changelog, version, commit);
      await writeFile(notesFile, notes);
      gh(["release", "create", tag, "--repo", repository, "--draft", "--target", commit,
        "--title", `Coolto ${version}`, "--notes-file", notesFile]);
    }
    gh(["release", "upload", tag, ...files, "--repo", repository, "--clobber"]);
    // Only now: the text must not name files that are not there.
    notes = await withFiles(notes ?? "", system, files);
    await writeFile(notesFile, notes);
    gh(["release", "edit", tag, "--repo", repository, "--draft", "--notes-file", notesFile]);
    await report(repository, tag, files, missingSystems(notes));
  } finally { await rm(work, { recursive: true, force: true }); }
}

/** In the log, and on the page of the run on GitHub. */
async function report(repository, tag, files, missing) {
  const next = missing.length
    ? `Not finished: the ${missing.join(" and ")} files are still missing. Wait for the other release workflow, or run it from the same commit.`
    : "Both systems are there. Check the draft and publish it by hand.";
  const text = `Draft ${tag} now holds:\n${files.map((file) => `- ${file.split(/[\\/]/u).at(-1)}`).join("\n")}\n\n${next}\nhttps://github.com/${repository}/releases`;
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
