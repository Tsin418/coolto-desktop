import { app, dialog, type BrowserWindow } from "electron";
import { join } from "node:path";

import { hostText } from "../host-language.js";

const MATERIAL_EXTENSIONS =
  ["pdf", "docx", "txt", "md", "markdown", "png", "jpg", "jpeg"];

function qaMaterialImportPaths(): string[] | undefined {
  const raw = process.env.COOLTO_QA_MATERIAL_PATHS?.trim();
  if (!raw || app.isPackaged) return undefined;
  return raw.split(/[;,]/u).map((entry) => entry.trim()).filter(Boolean);
}

export function createMaterialFileDialogSelectors(window: BrowserWindow) {
  return {
    selectPaths: async (): Promise<string[]> => {
      const qaPaths = qaMaterialImportPaths();
      if (qaPaths?.length) return qaPaths;
      const selection = await dialog.showOpenDialog(window, {
        title: hostText("选择材料文件"),
        properties: ["openFile", "multiSelections"],
        filters: [{ name: hostText("文档材料"), extensions: MATERIAL_EXTENSIONS }],
      });
      return selection.canceled ? [] : selection.filePaths;
    },
    selectExportPath: async (): Promise<string | undefined> => {
      const result = await dialog.showSaveDialog(window, {
        title: hostText("导出材料备份"),
        defaultPath: join(app.getPath("documents"), "coolto-materials-backup.json"),
        buttonLabel: hostText("导出"),
        filters: [{ name: hostText("材料备份"), extensions: ["json"] }],
        properties: ["createDirectory", "showOverwriteConfirmation"],
      });
      return result.canceled ? undefined : result.filePath;
    },
    selectRestorePath: async (): Promise<string | undefined> => {
      const result = await dialog.showOpenDialog(window, {
        title: hostText("恢复材料备份"),
        properties: ["openFile"],
        filters: [{ name: hostText("材料备份"), extensions: ["json"] }],
      });
      return result.canceled ? undefined : result.filePaths[0];
    },
  };
}
