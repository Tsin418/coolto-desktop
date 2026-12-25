import type { AttachmentRemoveInput, DesktopApi } from "@desktop/types";
import { aiReady } from "../settings/ai-ready";

type Api = Pick<DesktopApi, "aiProvider" | "attachments" | "deliveryResumeFiles" | "experiences" | "library">;

/**
 * What to do at once with a file that came without a word. Only while there is no written resume and no
 * experience: then a PDF or a Word file is the user's resume, unless it reads as a job posting.
 */
export async function dropKind(api: Api, file: AttachmentRemoveInput): Promise<"organise" | "keep" | undefined> {
  const [experiences, originals, written] = await Promise.all([
    api.experiences.search({ status: "active", limit: 1 }), api.deliveryResumeFiles.list(), api.library.list(),
  ]);
  if (experiences.items.length || written.length) return undefined;
  if (await api.attachments.resumeKind(file) !== "resume") return undefined;
  // A kept file that nothing was made from yet does not stand in the way of organising.
  if (await aiReady(api)) return "organise";
  // Without a model the first file is kept as it is, ready to be sent with an application.
  return originals.length ? undefined : "keep";
}
