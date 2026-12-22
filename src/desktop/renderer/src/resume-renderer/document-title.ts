import type { ResumeStructure } from "../../../../resume/types";

/** Readers of the PDF see this as the name of the window or browser tab. */
export function resumeDocumentTitle(structure: ResumeStructure): string {
  const kind = structure.language.startsWith("en") ? "Resume" : "简历";
  const name = structure.contact?.name?.trim();
  return name ? `${name} - ${kind}` : kind;
}
