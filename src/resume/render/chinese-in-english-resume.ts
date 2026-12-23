import type { ResumeStructure } from "../types.js";
import { presentResumeItemPieces } from "./item-presentation.js";

/**
 * Names the host prints as the user wrote them (school, employer, place, own name) and that are still
 * Chinese in an English resume. They are never translated by guess, so the user has to know about them.
 */
export function chineseInEnglishResume(structure: ResumeStructure): string[] {
  if (!/^en/iu.test(structure.language)) return [];
  const printed = [
    structure.contact?.name,
    structure.contact?.location,
    ...structure.sections.flatMap((section) => section.items.flatMap((item) =>
      presentResumeItemPieces(item, section.type, structure.language))),
  ];
  return [...new Set(printed.flatMap((value) =>
    value && /\p{Script=Han}/u.test(value) ? [value.trim()] : []))];
}
