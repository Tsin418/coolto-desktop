import { app, dialog, type BrowserWindow } from "electron";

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
  };
}
