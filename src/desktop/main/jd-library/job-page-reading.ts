/**
 * Reads the job behind a link for the dialogs: with a plain request first, and only when the page says
 * it needs a browser (or sends a visitor without cookies in circles), in the unseen window. A page
 * that asks for a sign-in or a check, or that says the job is closed, is not tried again.
 */
import { TOO_MANY_REDIRECTS } from "../../../net/fetch-public-https-text.js";
import { companyOfSite } from "../../../jd/company-of-site.js";
import type { JobPage } from "../../../jd/page/job-page-types.js";
import { NoJobOnPageError } from "../../../jd/page/page-problem.js";
import { readJobPage } from "../../../jd/page/read-job-page.js";
import { READ_STOPPED } from "./hidden-page-reader.js";

export interface JobPageReading {
  /** `opening`: the page is now being opened in the background, which takes some seconds longer. */
  read(url: string, opening?: () => void): Promise<JobPage>;
  /** Cancel, a closed window or quitting: every read under way ends at once. */
  stop(): void;
}
export interface JobPageReadingPorts {
  plain?: typeof readJobPage;
  hidden: { read(url: string, signal: AbortSignal): Promise<JobPage> };
  /** The jobs in the library, for the company of an employer's recruiting address. */
  saved?: () => Promise<ReadonlyArray<{ sourceUrl: string | null; company: string | null }>>;
}

const needsABrowser = (error: unknown): boolean => error instanceof NoJobOnPageError ? error.problem === "script"
  : error instanceof Error && error.message === TOO_MANY_REDIRECTS;

export function createJobPageReading({ plain = readJobPage, hidden, saved }: JobPageReadingPorts): JobPageReading {
  const running = new Set<AbortController>();
  /** A help only: without the library the company stays for the user to fill in. */
  const named = async (page: JobPage, url: string): Promise<JobPage> => {
    if (page.company || page.jobs || !saved) return page;
    const company = companyOfSite(page.sourceUrl || url, await saved().catch(() => []), page.rawText);
    return company ? { ...page, company, companyFrom: "saved" } : page;
  };
  return {
    read: async (url, opening) => {
      const stop = new AbortController();
      running.add(stop);
      try {
        const page = await plain(url, { signal: stop.signal }).catch((error: unknown) => {
          if (stop.signal.aborted || !needsABrowser(error)) throw error;
          opening?.();
          return hidden.read(url, stop.signal);
        });
        return await named(page, url);
      } catch (error) {
        throw stop.signal.aborted ? new Error(READ_STOPPED) : error;
      } finally {
        running.delete(stop);
      }
    },
    stop: () => { for (const one of running) one.abort(); },
  };
}
