/** Keeps several jobs of a list with one click. Runs in the window and in the host; no model is asked. */
import type { JdDuplicate, JdFormInput, JdWriteProposal } from "../library-types.js";
import type { JobPage, JobPageLink } from "./job-page-types.js";

export type JobLinkState = "saved" | "known" | "failed";
export interface JobLinkResult { url: string; state: JobLinkState; jdId?: string; reason?: unknown }

export interface JobLinkPorts {
  read(url: string): Promise<JobPage>;
  prepare(input: JdFormInput): Promise<JdWriteProposal>;
  execute(proposalId: string): Promise<{ jdId: string }>;
  /** What is kept of a job whose page cannot be read, such as its card on the list. */
  instead?(link: JobPageLink, error: unknown): JdFormInput | undefined;
  onResult?(result: JobLinkResult): void;
  stopped?(): boolean;
  /** Where something else saves jobs too, all of them share one line. */
  alone?: OneAtATime;
  /** The jobs saved so far, where one list is saved in several calls. */
  mine?: Set<string>;
}

export type OneAtATime = <T>(run: () => Promise<T>) => Promise<T>;

/** Whether a job is there already can only be told once the save before it has ended. */
export function oneAtATime(): OneAtATime {
  let last: Promise<unknown> = Promise.resolve();
  return (run) => {
    const mine = last.then(run);
    last = mine.catch(() => undefined);
    return mine;
  };
}

/** A person opens a page or two at a time; so does the app. */
const AT_ONCE = 2;

export async function saveJobLinks(links: readonly JobPageLink[], ports: JobLinkPorts): Promise<JobLinkResult[]> {
  const waiting = [...links];
  const results: JobLinkResult[] = [];
  const mine = ports.mine ?? new Set<string>();
  const alone = ports.alone ?? oneAtATime();
  const next = async (): Promise<void> => {
    for (let link = waiting.shift(); link && !ports.stopped?.(); link = waiting.shift()) {
      const result = await saveOne(link, ports, mine, alone);
      results.push(result);
      ports.onResult?.(result);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, next));
  return results;
}

async function saveOne(link: JobPageLink, ports: JobLinkPorts, mine: Set<string>, alone: OneAtATime): Promise<JobLinkResult> {
  try {
    const form = await formOf(link, ports);
    return await alone(async () => {
      const { id, duplicate } = await ports.prepare(form);
      if (duplicate && isKnown(duplicate, mine)) return { url: link.url, state: "known", jdId: duplicate.jdId };
      const { jdId } = await ports.execute(id);
      mine.add(jdId);
      return { url: link.url, state: "saved", jdId };
    });
  } catch (reason) {
    return { url: link.url, state: "failed", reason };
  }
}

/** The user picked this very job. One name used twice, or one text for two cities, is no repetition. */
function isKnown({ reason, page, jdId }: JdDuplicate, mine: ReadonlySet<string>): boolean {
  if (reason === "same_title_company" || page === "another") return false;
  return page === "same" || !mine.has(jdId);
}

async function formOf(link: JobPageLink, ports: JobLinkPorts): Promise<JdFormInput> {
  try {
    const page = await ports.read(link.url);
    if (page.jobs) throw new Error(page.notice);
    return {
      // A name filled in from saved jobs gives way to the one on the list.
      title: page.title || link.title, company: (page.companyFrom ? link.company || page.company : page.company || link.company) || null, location: page.location || link.location || null,
      rawText: page.rawText, sourceUrl: page.sourceUrl || link.url, required: page.required, preferred: page.preferred,
      sourceKind: "imported",
    };
  } catch (error) {
    const kept = ports.instead?.(link, error);
    if (kept) return kept;
    throw error;
  }
}
