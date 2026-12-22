import { app, dialog, type BrowserWindow, type MessageBoxOptions } from "electron";

import { hostText } from "./host-language.js";
import type { WindowClosePromptMode } from "./window-close-policy.js";

export type TrayAnswer = "hide" | "quit" | "stay";

/** What the window's X and quitting do, as far as the guard needs to know. */
export interface WindowCloseRules {
  /** The user wants the X to quit. */
  closeQuits(): boolean;
  /** The first X explains where Coolto goes; nothing to ask means it just hides. */
  firstClose(): Promise<TrayAnswer> | undefined;
  /** The page holds unsaved input and will not unload. */
  pageBlocksQuit(): Promise<boolean>;
}

export async function askFirstClose(window: BrowserWindow): Promise<TrayAnswer> {
  const { response } = await dialog.showMessageBox(window, {
    type: "info",
    title: "Coolto",
    message: hostText("关闭窗口后，Coolto 会留在系统托盘"),
    detail: hostText("提醒和正在运行的任务会继续，点击托盘图标可以重新打开。这个选择会记住，可以在“设置 → 个人档案”里更改。"),
    buttons: ["留在托盘", "退出 Coolto", "取消"].map(hostText),
    defaultId: 0, cancelId: 2, noLink: true,
  });
  return response === 0 ? "hide" : response === 1 ? "quit" : "stay";
}

/** The page is gone, so the question has to be a native one. Resolves to true to load it again. */
export async function askAfterRepeatedCrash(window: BrowserWindow): Promise<boolean> {
  const { response } = await dialog.showMessageBox(window, {
    type: "error",
    title: "Coolto",
    message: hostText("Coolto 的界面连续停止工作"),
    detail: hostText("已保存的数据不受影响。可以重新载入界面；如果再次出现，请退出后重新打开 Coolto。"),
    buttons: ["重新载入", "退出 Coolto"].map(hostText),
    defaultId: 0, cancelId: 0, noLink: true,
  });
  if (response !== 0) app.quit();
  return response === 0;
}

/** Names what is not saved and offers save, keep the last saved version, or stay. */
export function unsavedResumePrompt(mode: WindowClosePromptMode, failed: boolean): MessageBoxOptions {
  const hiding = mode === "hide";
  return {
    type: failed ? "error" : "warning",
    title: failed ? hostText("本地自动保存失败") : hostText("还有修改尚未保存"),
    message: failed
      ? hiding
        ? hostText("最近的简历修改没有成功保存到本机，直接关闭窗口可能丢失内容")
        : hostText("最近的简历修改没有成功保存到本机，直接退出可能丢失内容")
      : hiding
        ? hostText("是否先把当前简历修改保存到本机再关闭窗口？")
        : hostText("是否先把当前简历修改保存到本机再退出？"),
    detail: failed
      ? hostText("建议返回应用重试；也可以仅保留最后一次成功保存的本地草稿")
      : hostText("简历库保存和 PDF 导出不影响本地自动草稿"),
    buttons: (hiding
      ? ["保存本地草稿并关闭到托盘", "保留上次本地草稿并关闭到托盘", "取消"]
      : ["保存本地草稿并退出", "保留上次本地草稿并退出", "取消"]).map(hostText),
    defaultId: 0,
    cancelId: 2,
    noLink: true,
  };
}
