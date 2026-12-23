import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { releaseProblems } from "./release-version.mjs";

/** GitHub's command line tool. It is on every build machine and reads GH_TOKEN. */
export function gh(args) {
  const result = spawnSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 32 * 1024 * 1024 });
  if (result.error) throw new Error(`Could not run gh: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`gh ${args.slice(0, 3).join(" ")} failed (${result.status})`);
  return result.stdout;
}

/** Releases (drafts too, for a token that may write) and tags of the repository. */
export function published(repository) {
  const list = (what) => JSON.parse(gh(["api", `repos/${repository}/${what}?per_page=100`]));
  return { releases: list("releases"), tags: list("tags") };
}

/** Throws with everything that is wrong with the version, the tag or the changelog of this release. */
export async function assertReleasable(root, { releases, tags, commit, ref }) {
  const read = (name) => readFile(join(root, name), "utf8");
  const { version } = JSON.parse(await read("package.json"));
  const { version: lockVersion } = JSON.parse(await read("package-lock.json"));
  const changelog = await read("CHANGELOG.md");
  const problems = releaseProblems({ version, lockVersion, changelog, releases, tags, commit, ref });
  if (problems.length) throw new Error(`This cannot be released:\n${problems.map((problem) => `- ${problem}`).join("\n")}`);
  return { version, changelog };
}
