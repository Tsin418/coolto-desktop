import type { DeliveryResumeFile } from "../../../delivery-resume-files/types.js";
import { readFileParts } from "../../../files/parse-selected-file.js";

const MAX_TEXT = 12_000;
/** Mail addresses, mobile and international numbers, and ID card numbers: no preparation needs them. */
const PERSONAL = [
  /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gu,
  /(?<!\d)\d{17}[\dXx](?![\dXx])/gu,
  /(?<!\d)(?:\+?86[- ]?)?1[3-9]\d[- ]?\d{4}[- ]?\d{4}(?!\d)/gu,
  /\+\d[\d ()-]{7,}\d/gu,
];

interface OriginalResumeSource {
  get(fileId: string): Promise<DeliveryResumeFile>;
  content(fileId: string): Promise<Uint8Array>;
}

/**
 * The words of an original resume, read on this computer without OCR; undefined when the file
 * holds none that can be read, such as a scan.
 */
export async function originalResumeText(
  files: OriginalResumeSource, { fileId }: { fileId: string },
): Promise<string | undefined> {
  const file = await files.get(fileId);
  const content = Buffer.from(await files.content(fileId));
  try {
    const { parts } = await readFileParts({
      metadata: { id: file.id, filename: file.originalFilename, type: file.type, sizeBytes: file.sizeBytes }, content,
    });
    const text = PERSONAL.reduce((all, pattern) => all.replace(pattern, "…"),
      parts.map((part) => part.text.trim()).filter(Boolean).join("\n\n"));
    return text ? text.slice(0, MAX_TEXT) : undefined;
  } catch { return undefined; }
}
