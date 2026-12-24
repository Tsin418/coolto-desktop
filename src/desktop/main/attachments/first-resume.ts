import type { DeliveryResumeFileRepository } from "../../../delivery-resume-files/file-repository.js";
import type { SelectedFileRegistry } from "../../../files/selected-file-registry.js";

/** "job" is a posting; anything else in a PDF or a Word file is taken for the user's resume. */
export async function firstResumeKind(files: SelectedFileRegistry, fileId: unknown): Promise<"resume" | "job" | undefined> {
  if (typeof fileId !== "string" || !files.has(fileId)) return undefined;
  const found = files.list().find(({ id }) => id === fileId);
  if (found?.type !== "pdf" && found?.type !== "docx") return undefined;
  // A file that cannot be read is not decided about here; sending it says why.
  return (await files.reading(fileId)).isJobPosting().then((job) => job ? "job" as const : "resume" as const, () => undefined);
}

export async function keepAttachedOriginal(
  files: SelectedFileRegistry, fileId: unknown, originals: Pick<DeliveryResumeFileRepository, "importContent">,
): Promise<{ title: string }> {
  if (typeof fileId !== "string" || !files.has(fileId)) throw new Error("这份附件已经不在了，请重新添加");
  const { metadata, content } = await files.read(fileId);
  const { title } = await originals.importContent(metadata.filename, content);
  return { title };
}
