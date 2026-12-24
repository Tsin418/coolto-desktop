import { net } from "electron";

import type { AgentHarnessServices } from "../../../agent-task/agent-harness-services.js";
import { CompanyBoards } from "../../../job-search/board-reader.js";
import { PoliteJobFetcher } from "../../../job-search/job-reader.js";
import { JobScoutController } from "../../../job-scout/job-scout-controller.js";
import { fetchPublicHttpsPage } from "../../../net/fetch-public-https-text.js";

/**
 * One way out for the search page and the background tasks, so together they still leave each site
 * its pauses. The browser's network stack follows the system proxy, which many overseas boards need.
 */
export const jobFetcher = new PoliteJobFetcher((url, init) => net.fetch(url, init));
export const companyBoards = new CompanyBoards(jobFetcher, (url) => fetchPublicHttpsPage(url));

export function createJobScout(conversationId: string, harness: AgentHarnessServices): JobScoutController {
  return new JobScoutController(conversationId, harness, companyBoards);
}
