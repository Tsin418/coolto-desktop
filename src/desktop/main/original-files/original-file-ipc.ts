import { app, dialog, shell, type BrowserWindow, type IpcMain } from "electron";
import { extname, join } from "node:path";

import type { MaterialMediaKind } from "../../../material/material-types.js";
import type { OriginalFileReference } from "../../shared/types/original-files.js";
import { hostText } from "../host-language.js";
import type { UserServices } from "../user-services-contract.js";
import { OriginalFileCopies, type OriginalFile } from "./original-file-copies.js";

export const ORIGINAL_FILE_IPC_CHANNELS = [
  "original-files:save-copy", "original-files:open-copy", "original-files:show-copy",
] as const;

type Files = Pick<UserServices, "deliveryResumeFiles" | "material">;

const EXTENSIONS: Record<MaterialMediaKind, string> = {
  pdf: ".pdf", scanned_pdf: ".pdf", docx: ".docx", text: ".txt", markdown: ".md",
  png: ".png", jpg: ".jpg", jpeg: ".jpg",
};

export async function readOriginalFile(services: Files, file: OriginalFileReference): Promise<OriginalFile> {
  if (file.kind === "delivery_resume") {
    const { originalFilename } = await services.deliveryResumeFiles.get(file.id);
    return { filename: originalFilename, content: await services.deliveryResumeFiles.content(file.id) };
  }
  const record = await services.material.ipc.repository.get(file.id);
  if (!record) throw new Error("材料不存在或已删除");
  const { originalFilename, title, mediaKind } = record.asset.metadata;
  const extension = EXTENSIONS[mediaKind];
  const name = originalFilename?.trim() || title.replace(/[\\/:*?"<>|\p{Cc}]+/gu, " ").trim() || "Coolto";
  // Only a name that says what the file is can be opened again.
  const fits = extname(name).toLowerCase() === extension || (extension === ".jpg" && /\.jpeg$/iu.test(name))
    || (extension === ".md" && /\.markdown$/iu.test(name));
  return { filename: fits ? name : `${name}${extension}`, content: record.bytes };
}

export function registerOriginalFileIpc(
  ipcMain: IpcMain,
  window: BrowserWindow,
  servicesForCurrentUser: () => Promise<Files>,
): void {
  const copies = new OriginalFileCopies({
    read: async (file) => readOriginalFile(await servicesForCurrentUser(), file),
    choosePath: async (suggestedFilename) => {
      const extension = extname(suggestedFilename).slice(1);
      const result = await dialog.showSaveDialog(window, {
        title: hostText("另存原文件"),
        defaultPath: join(app.getPath("documents"), suggestedFilename),
        buttonLabel: hostText("保存"),
        filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
        properties: ["createDirectory", "showOverwriteConfirmation"],
      });
      return result.canceled ? undefined : result.filePath || undefined;
    },
    openPath: (path) => shell.openPath(path),
    showInFolder: (path) => shell.showItemInFolder(path),
  });
  ipcMain.handle("original-files:save-copy", (_event, file: unknown) => copies.save(referenceOf(file)));
  ipcMain.handle("original-files:open-copy", (_event, file: unknown) => copies.open(referenceOf(file)));
  ipcMain.handle("original-files:show-copy", (_event, file: unknown) => copies.show(referenceOf(file)));
}

function referenceOf(value: unknown): OriginalFileReference {
  const file = value as Partial<OriginalFileReference> | null;
  if ((file?.kind !== "delivery_resume" && file?.kind !== "material") || typeof file.id !== "string") {
    throw new Error("文件引用无效");
  }
  return { kind: file.kind, id: file.id };
}
