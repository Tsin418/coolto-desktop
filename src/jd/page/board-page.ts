/** The job or the jobs behind the address of a recruiting system, read from its public answer. */
import { fetchPublicHttpsPage, type PublicHttpsDeps } from "../../net/fetch-public-https-text.js";
import { withoutHeadingMarks } from "../../net/html-page.js";
import { namesCompany } from "../duplicates.js";
import { readJdTextHints, splitRequirementLines } from "../requirement-lines.js";
import { normalizeJdSourceUrl } from "../source.js";
import { boardJobs, type BoardJob } from "./board-json.js";
import type { BoardLink } from "./board-link.js";
import type { JobPage } from "./job-page-types.js";
import { squeeze } from "./page-names.js";
import { IS_A_LIST, IS_A_LONG_LIST, JOB_PAGE_PROBLEMS, NoJobOnPageError } from "./page-problem.js";

/** One company with hundreds of jobs answers with several megabytes. */
const MAX_ANSWER_BYTES = 8_000_000;
const MAX_LISTED = 100;
const EMPTY = { title: "", company: "", location: "", rawText: "", required: [], preferred: [] };

/** Undefined when the system does not answer, or no longer knows the job; the page may still say why. */
export async function readBoardPage(link: BoardLink, sourceUrl: string, deps?: PublicHttpsDeps): Promise<JobPage | undefined> {
  let body: string;
  try {
    const answer = await fetchPublicHttpsPage(link.api, deps, MAX_ANSWER_BYTES);
    if (answer.kind !== "json" || answer.cut) return undefined;
    body = answer.body;
  } catch (error) {
    if (deps?.signal?.aborted) throw error;
    return undefined;
  }
  const jobs = boardJobs(body);
  if (!link.jobId) return jobs.length ? listed(jobs) : undefined;
  const wanted = link.jobId.toLowerCase();
  const job = jobs.length === 1 && !link.api.includes("?details") && !link.pageFirst ? jobs[0]
    : jobs.find(({ ids }) => ids.some((id) => id.toLowerCase() === wanted));
  return job ? described(job, link.board, sourceUrl) : undefined;
}

/** The answer itself, when the user pastes its address. */
export function boardAnswer(body: string, url: URL): JobPage {
  const jobs = boardJobs(body);
  const [only] = jobs;
  // "/v1/boards/{board}/jobs" of Greenhouse and "/v0/postings/{board}" of Lever.
  const board = nameIn(url.pathname.split("/").at(3) ?? "");
  if (!only) throw new NoJobOnPageError("none", { url: url.toString(), title: url.hostname, text: JOB_PAGE_PROBLEMS.none });
  return jobs.length > 1 ? listed(jobs) : described(only, board, normalizeJdSourceUrl(only.url)!);
}

function nameIn(part: string): string {
  try { return decodeURIComponent(part); } catch { return part; }
}

function listed(jobs: readonly BoardJob[]): JobPage {
  return { ...EMPTY, sourceUrl: "", notice: jobs.length > MAX_LISTED ? IS_A_LONG_LIST : IS_A_LIST,
    jobs: jobs.slice(0, MAX_LISTED).map(({ title, company, location, url }) =>
      ({ title, url: normalizeJdSourceUrl(url)!, ...(company ? { company } : {}), ...(location ? { location } : {}) })) };
}

function described(job: BoardJob, board: string, sourceUrl: string): JobPage {
  const marked = job.description();
  const text = withoutHeadingMarks(marked);
  // "2100 NVIDIA USA" is the unit that pays; the posting itself says "NVIDIA".
  const written = spelledLike(board, text);
  const shorter = written && squeeze(job.company).includes(squeeze(written)) ? written : "";
  // "411 Acme B.V.": the number is Workday's own.
  const coded = /^\d{2,5}\s+(?=\p{L})/u.test(job.company);
  const company = shorter || (coded ? written ?? job.company.replace(/^\d+\s+/u, "") : job.company) || readJdTextHints(`${job.title}\n${text}`).company || written || board;
  const said = company && namesCompany(text, company) ? [job.title, job.location] : [job.title, company, job.location];
  return {
    title: job.title, company, location: job.location, sourceUrl,
    rawText: [...said.filter(Boolean), "", text].join("\n").trim(), ...splitRequirementLines(marked),
  };
}

/** The system only knows the company as "huggingface"; the posting itself writes "Hugging Face". */
export function spelledLike(board: string, text: string): string | undefined {
  const wanted = squeeze(board);
  if (wanted.length < 3) return undefined;
  const words = text.match(/[\p{L}\p{N}][\p{L}\p{N}&.'’-]*/gu) ?? [];
  for (let at = 0; at < words.length; at += 1) {
    for (let count = 1; count <= 4; count += 1) {
      const name = words.slice(at, at + count).join(" ").replace(/(?:['’]s)?[.'’-]*$/u, "");
      if (squeeze(name) === wanted && /\p{Lu}/u.test(name)) return name;
    }
  }
  return undefined;
}
