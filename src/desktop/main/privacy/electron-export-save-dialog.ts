import { join } from "node:path";

import { app, dialog, type BrowserWindow } from "electron";

import { hostText } from "../host-language.js";
import type { ExportSaveDialog } from "./data-export-service.js";

export class ElectronExportSaveDialog implements ExportSaveDialog {
  public constructor(private readonly window: BrowserWindow) {}

  public async choosePath(suggestedFilename: string): Promise<string | undefined> {
    const result = await dialog.showSaveDialog(this.window, {
      title: hostText("导出 Coolto 数据"),
      defaultPath: join(app.getPath("documents"), suggestedFilename),
      buttonLabel: hostText("导出"),
      // Electron 要求过滤扩展名不含点；macOS 存储面板只认最后一段扩展名，
      // 多段扩展名可能被重复追加。建议文件名仍以 .coolto-export.json 结尾。
      filters: [{ name: "Coolto export", extensions: ["json"] }],
      properties: ["createDirectory", "showOverwriteConfirmation"],
    });
    return result.canceled ? undefined : result.filePath;
  }
}
