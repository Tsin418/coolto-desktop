import { readFileFieldLabel } from "./browser-file-label.js";
import type { WebContents } from "electron";

import type { FileUploadOutcome } from "../../../browser/types.js";
import { uploadFileInput } from "./browser-file-uploader.js";
import { readFormSnapshot, waitForStillForm } from "./browser-upload-settle.js";
import type { BrowserFieldWriteMeta } from "./browser-fill-log.js";
import { asksForOtherDocument } from "../../../browser/other-document.js";
import { sendGuardOf } from "./browser-send-guard.js";
import { assertUploadSendsNothing } from "./browser-user-only-fields.js";

/** Some sites send the application as soon as a file is chosen, and say so on the button. */
const UPLOAD_SENDS = /(?:上传|选择|附件|简历)[^，。,]{0,8}(?:并|即|后|直接|就)[^，。,]{0,6}(?:投递|提交|申请|发送|应聘)|(?:一键|直接|立即|快速)(?:投递|申请)|\b(?:upload|attach)\b.{0,30}(?:\band|&) ?(?:apply|submit|send)\b|\b(?:quick|easy|one-click) apply\b/iu;

/** Uploads and reports the change like any other filled field, so the review shows the file. */
export async function uploadPageFile(
  target: { webContents: WebContents; origin: string | null },
  fillId: string,
  picker: { pick(options: { accept: string; multiple: boolean }): Promise<string[]> },
  registeredPaths: readonly string[] | undefined,
  { onUploaded, mayWait }: { onUploaded(record: BrowserFieldWriteMeta): void; mayWait(): boolean },
): Promise<FileUploadOutcome> {
  const label = await readFileFieldLabel(target.webContents, fillId);
  if (UPLOAD_SENDS.test(label)) {
    throw new Error(`「${label.slice(0, 60)}」选好文件就会直接投递，Agent 禁止代选；请让用户自己在网页上选择文件`);
  }
  if (registeredPaths?.length && asksForOtherDocument(label)) {
    throw new Error(`「${label.slice(0, 60)}」要的不是简历，没有上传；这类材料请让用户自己在网页上选择文件`);
  }
  await assertUploadSendsNothing(target.webContents, fillId, label);
  const guard = sendGuardOf(target.webContents);
  await guard.arm("write");
  const outcome = await uploadFileInput(
    target.webContents, fillId, target.origin, picker, registeredPaths,
  );
  if (outcome.cancelled) return outcome;
  // Noted before the wait: the user may take the access back meanwhile, which clears the notes.
  onUploaded({ elementType: "input", label, valueBefore: "", valueAfter: outcome.filenames.join("、") });
  await waitForStillForm(async () => mayWait() ? readFormSnapshot(target.webContents) : null);
  // Once the access is taken back the page is not read any more.
  return mayWait() && await guard.takeStopped() ? { ...outcome, stopped: true } : outcome;
}
