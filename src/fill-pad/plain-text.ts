import { stripMaterialMarkers } from "../experience/material-content.js";

/** A form box shows marks of Markdown as they are, so they are taken out before copying. */
export function plainText(content: string): string {
  return stripMaterialMarkers(content)
    .replace(/\r\n?/gu, "\n")
    .replace(/^[ \t]*#{1,6}[ \t]+/gmu, "")
    .replace(/\*\*(?=\S)(.{1,1000}?)(?<=\S)\*\*/gu, "$1")
    // Inside a word they are part of a name, as in user__id.
    .replace(/(?<![\p{L}\p{N}_])__(?=\S)(.{1,1000}?)(?<=\S)__(?![\p{L}\p{N}_])/gu, "$1")
    .replace(/`([^`\n]+)`/gu, "$1")
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/gu, "$1 $2")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
}
