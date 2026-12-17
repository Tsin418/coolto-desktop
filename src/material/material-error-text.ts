import { hasUnsafeMaterialText } from "./material-types.js";

export const MATERIAL_OCR_FAILED_MESSAGE = "OCR 处理失败，请重试";
const MAX_ERROR_LENGTH = 200;
// Any separator, drive colon or quote can belong to a path in a runtime error (ENOENT 'C:\...').
const PATH_LIKE_PATTERN = /[\\/:'"`~]/u;

/**
 * Error text that may reach the renderer or an export: short host wording with nothing that can
 * be a path, address or secret. Anything else becomes a fixed, retryable message.
 */
export function safeMaterialErrorText(value: string | null, fallback = MATERIAL_OCR_FAILED_MESSAGE): string | null {
  if (value === null) return null;
  const text = value.trim();
  return text && text.length <= MAX_ERROR_LENGTH && !PATH_LIKE_PATTERN.test(text.normalize("NFKC")) && !hasUnsafeMaterialText(text)
    ? text : fallback;
}

export function materialOcrFailureText(error: unknown): string {
  return safeMaterialErrorText(error instanceof Error ? error.message : "") ?? MATERIAL_OCR_FAILED_MESSAGE;
}
