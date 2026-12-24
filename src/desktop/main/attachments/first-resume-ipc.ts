import type { IpcMain } from "electron";

import type { AttachmentRemoveInput } from "../../shared/types.js";
import type { UserServices } from "../user-services.js";
import { firstResumeKind, keepAttachedOriginal } from "./first-resume.js";

/** For a resume handed over by somebody who has none yet. */
export function registerFirstResumeIpc(ipcMain: IpcMain, services: () => Promise<UserServices>): void {
  ipcMain.handle("attachments:resume-kind", async (_event, input: AttachmentRemoveInput) => {
    const current = await services();
    await current.conversations.get(input?.conversationId);
    return firstResumeKind(current.selectedFiles.forConversation(input.conversationId), input.fileId);
  });
  ipcMain.handle("attachments:keep-original", async (_event, input: AttachmentRemoveInput) => {
    const current = await services();
    await current.conversations.get(input?.conversationId);
    return keepAttachedOriginal(
      current.selectedFiles.forConversation(input.conversationId), input.fileId, current.deliveryResumeFiles,
    );
  });
}
