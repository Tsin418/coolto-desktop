import { readFileFieldLabel } from "./browser-file-label.js";
import type { WebContents } from "electron";

import type { BrowserFieldWriteRecord, FileUploadOutcome } from "../../../browser/types.js";
import { uploadFileInput } from "./browser-file-uploader.js";
import type { BrowserFieldWriteMeta } from "./browser-fill-log.js";


/** Uploads and reports the change like any other filled field, so the review shows the file. */
export async function uploadPageFile(
  target: { webContents: WebContents; origin: string | null },
  fillId: string,
  picker: { pick(options: { accept: string; multiple: boolean }): Promise<string[]> },
  registeredPaths?: readonly string[],
): Promise<{ outcome: FileUploadOutcome; record?: BrowserFieldWriteMeta }> {
  const label = await readFileFieldLabel(target.webContents, fillId);
  const outcome = await uploadFileInput(
    target.webContents, fillId, target.origin, picker, registeredPaths,
  );
  if (outcome.cancelled) return { outcome };
  const elementType: BrowserFieldWriteRecord["elementType"] = "input";
  return { outcome, record: {
    elementType, label, valueBefore: "", valueAfter: outcome.filenames.join("、"),
  } };
}
