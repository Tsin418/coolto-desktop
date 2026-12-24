import { createElectronApplyDrafts } from "./apply/electron-apply-drafts.js";
import type { ScannedPageReader } from "../../files/selected-document.js";
import { ConversationSelectedFiles } from "./conversation-selected-files.js";
import { createElectronDeliveryResumeFiles } from "./delivery-resume-files/electron-delivery-resume-files.js";

export function createUserFileServices(apiBaseUrl: string, ownerId: string, scans?: ScannedPageReader) {
  return {
    applyDrafts: createElectronApplyDrafts(apiBaseUrl, ownerId),
    selectedFiles: new ConversationSelectedFiles(scans),
    deliveryResumeFiles: createElectronDeliveryResumeFiles(apiBaseUrl, ownerId),
  };
}

export type UserFileServices = ReturnType<typeof createUserFileServices>;
