import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative } from "node:path";

import { requestedHosts } from "../packaged-app.mjs";
import { DOCX_MARK, PDF_MARK, PERSON, PHONE } from "../packaged-fixtures.mjs";
import { JOB_SITE_HOSTS } from "../packaged-job-sites.mjs";
import { MOCK_KEY } from "../packaged-mock-model.mjs";

export async function noPlainText({ profile }) {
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

export function noPageErrors({ app, problems }) {
  const all = [...problems, ...app.problems];
  if (all.length) throw new Error(`${all.length} errors in the page:\n${[...new Set(all)].join("\n")}`);
}

export async function nothingLeft({ options, netLogs, model }) {
  const [first, second] = (await Promise.all(netLogs.map(requestedHosts)))
    .map((hosts) => hosts.filter((host) => !/^127\.0\.0\.1(?::\d+)?$/u.test(host)));
  // The one search for jobs and the one click on "check for updates" were made in the first run.
  // The job sites are answered on this computer: see packaged-job-sites.mjs.
  const asked = [...JOB_SITE_HOSTS, ...(options.unprotected ? [] : ["github.com"])].sort();
  if (first.join() !== asked.join() || second.length) {
    throw new Error(`Hosts asked for: ${first.join(", ") || "none"}; after the restart: ${second.join(", ") || "none"}. `
      + `Expected: ${asked.join(", ") || "none"}; after the restart: none`);
  }
  if (model.seen.unexpected.length) throw new Error(`Unexpected model requests: ${model.seen.unexpected.join(", ")}`);
}
