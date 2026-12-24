import type { AgentHarnessServices } from "../../../agent-task/agent-harness-services.js";
import { CompanyBoards } from "../../../job-search/board-reader.js";
import { PoliteJobFetcher, type JobFetch } from "../../../job-search/job-reader.js";
import { JobScoutController } from "../../../job-scout/job-scout-controller.js";
import { fetchPublicHttpsPage } from "../../../net/fetch-public-https-text.js";

let send: JobFetch = () => Promise.reject(new Error("The app has not handed over its network"));

/**
 * Handed over when the app starts. This file cannot import Electron: tests run it without, and
 * `import("electron")` on the first request fails in the protected bundle, which is no module.
 */
export function setJobNetwork(fetcher: JobFetch): void {
  send = fetcher;
}

/**
 * One way out for the search page and the background tasks, so together they still leave each site
 * its pauses. The browser's network stack follows the system proxy, which many overseas boards need.
 */
export const jobFetcher = new PoliteJobFetcher((url, init) => send(url, init));
export const companyBoards = new CompanyBoards(jobFetcher, (url) => fetchPublicHttpsPage(url));

export function createJobScout(conversationId: string, harness: AgentHarnessServices): JobScoutController {
  return new JobScoutController(conversationId, harness, companyBoards);
}
