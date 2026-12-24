/** The steps the OCR process reports; "page" again when a page is done and the next one starts. */
export type OcrStage = "start" | "picture" | "engine" | "page";

/**
 * How long each step may take before the process counts as stuck. Measured here: engine start under
 * a second, 9 seconds with twice as many busy programs as processors; a page about the same.
 */
export const OCR_STAGE_LIMIT_MS: Record<OcrStage, number> = {
  /** From the request to the first sign of life. */
  start: 30_000,
  /** A very large photo is made smaller first. */
  picture: 60_000,
  engine: 30_000,
  /** Below the process's own 120 seconds for a page, which it cannot keep when it is stuck. */
  page: 90_000,
};

export const OCR_STALLED_MESSAGE = "识别没有完成，请重试";

export function isOcrStage(value: unknown): value is OcrStage {
  return typeof value === "string" && value !== "start" && Object.hasOwn(OCR_STAGE_LIMIT_MS, value);
}
