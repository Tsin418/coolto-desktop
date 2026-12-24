import type { DeliveryResumeFileRepository } from "../../../delivery-resume-files/file-repository.js";
import { pdfFirstPage } from "../../../files/pdf-first-page.js";
import type { DeliveryResumeFilePreview, DeliveryResumeFileSelectInput } from "../../shared/types/delivery-resume-files.js";

/** The first page as a picture; nothing for a Word file. */
export async function originalResumePreview(
  repository: Pick<DeliveryResumeFileRepository, "get" | "content">, input: DeliveryResumeFileSelectInput,
): Promise<DeliveryResumeFilePreview | undefined> {
  const file = await repository.get(input.fileId);
  if (file.type !== "pdf") return undefined;
  const { png, pageCount } = await pdfFirstPage(file.originalFilename, await repository.content(file.id));
  return { dataUrl: `data:image/png;base64,${Buffer.from(png).toString("base64")}`, pageCount };
}
