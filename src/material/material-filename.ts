import { hasUnsafeLocalMaterialFilename, hasUnsafeMaterialText } from "./material-types.js";

export const MATERIAL_FALLBACK_TITLE = "本地材料";
const MAX_FILENAME_LENGTH = 255;
const MAX_TITLE_LENGTH = 240;

/** The stored original file name: a bare local base name, never a path or an address (blank normalizes to null). */
export function isSafeMaterialFilename(value: unknown): value is string {
  if (typeof value !== "string" || value.length > MAX_FILENAME_LENGTH) return false;
  const trimmed = value.trim();
  return trimmed !== "." && trimmed !== ".." && !hasUnsafeLocalMaterialFilename(value);
}

/** The library's default title: the file's own name without its extension. */
export function materialTitleFromFilename(filename: string): string {
  const stem = filename.trim().replace(/\.[^.]+$/u, "").trim();
  return stem.slice(0, MAX_TITLE_LENGTH).replace(/[\uD800-\uDBFF]$/u, "").trim() || MATERIAL_FALLBACK_TITLE;
}

/**
 * A typed title is free text and keeps the address/secret checks. A title that is exactly the
 * default title of the stored (safe) file name follows the file-name rule instead, so "resume.v2"
 * from "resume.v2.pdf" is accepted while a typed "see example.com" is not.
 */
export function isSafeMaterialTitle(title: unknown, originalFilename: unknown): boolean {
  if (typeof title !== "string" || !title.trim() || title.length > MAX_TITLE_LENGTH) return false;
  if (!hasUnsafeMaterialText(title)) return true;
  return isSafeMaterialFilename(originalFilename) && title.trim() === materialTitleFromFilename(originalFilename);
}
