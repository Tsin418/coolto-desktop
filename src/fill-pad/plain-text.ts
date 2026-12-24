import { stripMaterialMarkers } from "../experience/material-content.js";

/** A form box shows marks of Markdown as they are, so they are taken out before copying. */
export function plainText(content: string): string {
  return stripMaterialMarkers(content)
    .replace(/\r\n?/gu, "\n")
    .replace(/^[ \t]*#{1,6}[ \t]+/gmu, "")
    .replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/gu, "$2")
    .replace(/`([^`\n]+)`/gu, "$1")
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/gu, "$1 $2")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
}
