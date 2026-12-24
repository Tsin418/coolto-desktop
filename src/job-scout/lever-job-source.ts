import type { JobSourceListing } from "../agent-task/browser-lead-types.js";
import { plainText } from "./job-source-text.js";

export interface LeverJob {
  id?: unknown;
  text?: unknown;
  hostedUrl?: unknown;
  descriptionPlain?: unknown;
  description?: unknown;
  lists?: unknown;
  salaryDescriptionPlain?: unknown;
  salaryDescription?: unknown;
  additionalPlain?: unknown;
  additional?: unknown;
  workplaceType?: unknown;
  categories?: { location?: unknown };
  createdAt?: unknown;
}

export function leverListing(job: LeverJob, company: string): JobSourceListing {
  if (typeof job.id !== "string" || typeof job.text !== "string" ||
      typeof job.hostedUrl !== "string") {
    throw new Error("Lever posting 缺少 id/text/hostedUrl");
  }
  return {
    externalId: job.id,
    company,
    role: job.text,
    location: String(job.categories?.location ?? ""),
    workplaceType: typeof job.workplaceType === "string" ? job.workplaceType : null,
    description: postingText(job),
    targetUrl: job.hostedUrl,
    sourceUpdatedAt: typeof job.createdAt === "number"
      ? new Date(job.createdAt).toISOString() : null,
  };
}

/**
 * Lever keeps only the opening and body in `description`; requirement and responsibility
 * bullets are in `lists` and the closing text in `additional`.
 */
function postingText(job: LeverJob): string {
  return [
    plainOrHtml(job.descriptionPlain, job.description),
    ...(Array.isArray(job.lists) ? job.lists.map(listText) : []),
    plainOrHtml(job.salaryDescriptionPlain, job.salaryDescription),
    plainOrHtml(job.additionalPlain, job.additional),
  ].filter(Boolean).join("\n\n");
}

function listText(value: unknown): string {
  const list = (value ?? {}) as { text?: unknown; content?: unknown };
  return [plainText(list.text), plainText(list.content)].filter(Boolean).join("\n");
}

function plainOrHtml(plain: unknown, html: unknown): string {
  return typeof plain === "string" && plain.trim() ? plain.trim() : plainText(html);
}
