/** What a release has to agree on before anything is built: its version, tag and changelog. */

const RELEASE_VERSION = /^v?(\d+)\.(\d+)\.(\d+)$/u;

export function versionNumbers(value) {
  const match = RELEASE_VERSION.exec(String(value).trim());
  return match ? match.slice(1).map(Number) : undefined;
}

/** Positive when `left` is the higher version. */
export function compareVersions(left, right) {
  const [a, b] = [versionNumbers(left), versionNumbers(right)];
  if (!a || !b) throw new Error(`Not a version like 1.2.3: ${a ? right : left}`);
  const index = a.findIndex((number, position) => number !== b[position]);
  return index < 0 ? 0 : a[index] - b[index];
}

export function nextVersion(version) {
  const numbers = versionNumbers(version);
  if (!numbers) throw new Error(`"version" in package.json is not like 1.2.3: ${version}`);
  return `${numbers[0]}.${numbers[1]}.${numbers[2] + 1}`;
}

/** The highest version of a published release or an existing tag. Other names are not versions. */
export function lastPublished(releases, tags) {
  return [...releases.filter((release) => !release.draft).map((release) => release.tag_name), ...tags.map((tag) => tag.name)]
    .filter(versionNumbers)
    .sort(compareVersions).at(-1);
}

/** The text below the version's own heading in CHANGELOG.md, or undefined without one. */
export function changelogSection(changelog, version) {
  const lines = changelog.replaceAll("\r\n", "\n").split("\n");
  const start = lines.findIndex((line) => new RegExp(`^## \\[?v?${version.replaceAll(".", "\\.")}\\]?(?:\\s|$)`, "u").test(line));
  if (start < 0) return undefined;
  const length = lines.slice(start + 1).findIndex((line) => /^## /u.test(line));
  const text = lines.slice(start + 1, length < 0 ? undefined : start + 1 + length).join("\n").trim();
  return text || undefined;
}

/**
 * Everything that would make this release wrong, in words that say what to do. Empty: go ahead.
 * `releases` and `tags` are GitHub's answers; `ref` is the tag a run was started from, if any.
 */
export function releaseProblems({ version, lockVersion, changelog, releases, tags, commit, ref }) {
  const raise = `Raise it with \`npm version <new version> --no-git-tag-version\`, which changes package.json and package-lock.json.`;
  if (!versionNumbers(version)) return [`"version" in package.json is "${version}", not three numbers like 1.2.3. ${raise}`];
  const problems = [];
  const tag = `v${version}`;
  if (lockVersion !== version) problems.push(`package.json says ${version}, package-lock.json says ${lockVersion}. ${raise}`);
  // This very tag may exist already: pushing it is one way to start the release.
  const own = tags.find((item) => item.name === tag);
  const last = lastPublished(releases, tags.filter((item) => item !== own));
  if (last && compareVersions(version, last) <= 0) {
    problems.push(`The version ${version} is not higher than the last published one, ${last}. Installed apps would not see it. ${raise}`);
  } else if (own && own.commit.sha !== commit) {
    problems.push(`The tag ${tag} already exists on another commit, ${own.commit.sha}; this is ${commit}. ${raise} `
      + `Only if nothing was ever published as ${tag}, delete the tag instead: git push --delete origin ${tag}`);
  }
  if (ref && ref !== tag) problems.push(`The tag ${ref} does not match the version ${version} in package.json; expected ${tag}.`);
  if (!changelogSection(changelog, version)) {
    problems.push(`CHANGELOG.md has no text under a heading "## [${version}] - <date>". `
      + `Rename "## [未发布]" to it and add a new, empty "## [未发布]" above.`);
  }
  return problems;
}
