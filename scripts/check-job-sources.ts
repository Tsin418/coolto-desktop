/**
 * Asks every public job source once and says how many jobs it gave. Run by hand when a source may
 * have changed: npm run qa:job-sources -- [--companies] [--workday] [--only=tencent,greenhouse]
 * Only published lists are read; nothing is sent to any of these sites.
 */
import { setTimeout as sleep } from "node:timers/promises";

import { JOB_BOARDS } from "../src/job-search/boards/index.js";
import type { BoardProvider } from "../src/job-search/boards/board-address.js";
import { KNOWN_COMPANIES } from "../src/job-search/company-list.js";
import { PoliteJobFetcher } from "../src/job-search/job-reader.js";
import { matchJobs } from "../src/job-search/match.js";
import { JOB_SEARCH_SOURCES } from "../src/job-search/sources/index.js";
import type { FoundJob, JobSearchQuery } from "../src/job-search/types.js";

const QUERIES: Record<string, JobSearchQuery> = {
  "hk-government": { keyword: "主任", city: "香港", kind: "social" },
  himalayas: { keyword: "product manager", city: "", kind: "remote" },
  jobicy: { keyword: "engineer", city: "", kind: "remote" },
  ncss: { keyword: "产品经理", city: "上海", kind: "campus" },
};
/** One company for each system that is not in the list of known companies. */
const SAMPLES: ReadonlyArray<readonly [BoardProvider, string]> = [
  ["lever", "palantir"], ["workable", "huggingface"], ["recruitee", "channable"], ["personio", "personio"],
  ["teamtailor", "career.teamtailor.com"], ["moka", "social/moka/40"],
  // Its list has to be asked with POST, so it is read only when asked for.
  ...(process.argv.includes("--workday") ? [["workday", "nvidia/wd5/NVIDIAExternalCareerSite"] as const] : []),
];

const flags = process.argv.slice(2);
const only = flags.find((flag) => flag.startsWith("--only="))?.slice(7).split(",");
const wanted = (...names: string[]) => !only || names.some((name) => only.includes(name));
const fetcher = new PoliteJobFetcher(fetch);
let failed = 0;

for (const source of JOB_SEARCH_SOURCES.filter(({ id }) => wanted(id))) {
  const query = QUERIES[source.id] ?? { keyword: "产品经理", city: "", kind: "social" };
  await report(source.id, async () => {
    const reader = fetcher.reader(source.hosts);
    const { jobs, total } = await source.search(query, reader);
    const first = jobs[0];
    const text = first && !first.complete && source.detail ? (await source.detail(first, reader)).text : first?.text;
    return { jobs, total, text, kept: matchJobs(jobs, query).length };
  });
}

const boards = new Map<string, readonly [BoardProvider, string]>();
for (const sample of SAMPLES) boards.set(sample[0], sample);
for (const { provider, sourceKey } of KNOWN_COMPANIES) {
  const name = flags.includes("--companies") ? `${provider}/${sourceKey}` : provider;
  if (!boards.has(name)) boards.set(name, [provider, sourceKey]);
}
for (const [provider, key] of [...boards.values()].filter(([name, key]) => wanted(name, `${name}/${key}`))) {
  await report(`${provider}/${key}`, async () => {
    const board = JOB_BOARDS[provider];
    const reader = fetcher.reader(board.hosts(key));
    const { jobs, total, company } = await board.read(key, { keyword: "", city: "" }, reader);
    const first = jobs[0];
    const text = first && !first.complete && board.detail ? (await board.detail(first, key, reader)).text : first?.text;
    return { jobs, total, text, kept: jobs.length, company };
  });
}
console.log(failed ? `${failed} sources need a look` : "every source answered");
process.exitCode = failed ? 1 : 0;

interface Reading { jobs: FoundJob[]; total: number | null; text: string | undefined; kept: number; company?: string | null }

async function report(name: string, read: () => Promise<Reading>): Promise<void> {
  const started = Date.now();
  try {
    const { jobs, total, text, kept, company } = await read();
    // A list without a readable text means the site changed, even when it still answers.
    const healthy = jobs.length > 0 && Boolean(text?.trim());
    if (!healthy) failed += 1;
    console.log([
      healthy ? "ok  " : "BAD ", name.padEnd(38), `jobs=${jobs.length}`, `total=${total ?? "?"}`, `kept=${kept}`,
      `text=${text?.length ?? 0}`, `${Date.now() - started}ms`, company ? `company=${company}` : "", `| ${jobs[0]?.title ?? ""}`,
    ].filter(Boolean).join(" "));
  } catch (error) {
    failed += 1;
    console.log(`FAIL ${name.padEnd(38)} ${error instanceof Error ? error.message : String(error)}`);
  }
  await sleep(200);
}
