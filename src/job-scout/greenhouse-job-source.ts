import type { JobSourceListing } from "../agent-task/browser-lead-types.js";
import { decodeHtmlEntitiesOnce, plainText } from "./job-source-text.js";

export interface GreenhouseJob {
  id?: unknown;
  title?: unknown;
  location?: { name?: unknown };
  content?: unknown;
  absolute_url?: unknown;
  updated_at?: unknown;
}

export function greenhouseListing(job: GreenhouseJob, company: string): JobSourceListing {
  if ((typeof job.id !== "number" && typeof job.id !== "string") ||
      typeof job.title !== "string" || typeof job.absolute_url !== "string") {
    throw new Error("Greenhouse job 缺少 id/title/absolute_url");
  }
  return {
    externalId: String(job.id),
    company,
    role: job.title,
    location: String(job.location?.name ?? ""),
    workplaceType: null,
    // Greenhouse escapes `content`; decode once so tag stripping can run.
    description: plainText(decodeHtmlEntitiesOnce(job.content)),
    targetUrl: job.absolute_url,
    sourceUpdatedAt: typeof job.updated_at === "string" ? job.updated_at : null,
  };
}
