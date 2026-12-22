import { app, dialog, type BrowserWindow, type IpcMain } from "electron";

import type { WindowDraftSaveState } from "../shared/types.js";
import { resetQuitFlush, setQuitHold } from "./quit-flush.js";
import { hideWindowToTray } from "./window-close-hide.js";
import {
  closePromptAbortsQuit,
  resolveCloseCompletion,
  resolveWindowCloseAction,
  type WindowClosePromptMode,
} from "./window-close-policy.js";

export const WINDOW_CLOSE_IPC_CHANNELS = [
  "window:draft-save-state",
  "window:save-before-close-complete",
] as const;

export class WindowCloseGuard {
  private state: WindowDraftSaveState = "saved";
  private forceClose = false;
  private prompting = false;
  private pending: WindowClosePromptMode | undefined;
  /** A save-before-close request is out and its completion has not arrived. */
  private awaitingSave = false;
  /** The renderer process died; set until a (reloaded) page reports again. */
  private rendererGone = false;

  public constructor(
    private readonly window: BrowserWindow,
    private readonly shouldHide: () => boolean = () => true,
    private readonly onQuitAborted: () => void = () => {},
    private readonly quitApp: () => void = () => app.quit(),
  ) {
    window.on("close", (event) => {
      const action = resolveWindowCloseAction({
        forceClose: this.forceClose,
        quitting: !this.shouldHide(),
        draftState: this.state,
      });
      if (action === "allow") return;
      event.preventDefault();
      if (action === "hide") {
        hideWindowToTray(this.window);
        return;
      }
      void this.prompt(action === "prompt-hide" ? "hide" : "quit");
    });
    setQuitHold(() => {
      if (window.isDestroyed() || resolveWindowCloseAction({
        forceClose: this.forceClose, quitting: true, draftState: this.state,
      }) !== "prompt-quit") return false;
      // After every before-quit listener ran, so an abort is the last word on it.
      queueMicrotask(() => void this.prompt("quit"));
      return true;
    });
    // 页面 beforeunload（如经历页有未保存修改）静默拦下关闭时，本次退出已被取消；
    // 复位退出状态，否则之后点关闭按钮会直接关窗/退出，而不是收进托盘。
    // 从托盘退出时窗口是隐藏的：显示出来，让用户看到是哪处修改拦下了退出。
    window.webContents.on("will-prevent-unload", () => {
      this.forceClose = false;
      this.pending = undefined;
      this.onQuitAborted();
      window.show();
    });
    // A dead renderer can never answer "window:save-before-close": its unsaved
    // edits are gone, so treat it as a failed save instead of waiting forever.
    window.webContents.on("render-process-gone", () => {
      this.rendererGone = true;
      if (this.state === "dirty" || this.state === "saving") this.state = "error";
      if (this.awaitingSave) this.completeSave(false);
    });
  }

  public requestClose(): void {
    this.window.close();
  }

  public report(state: WindowDraftSaveState): void {
    this.rendererGone = false;
    this.state = state;
  }

  public completeSave(success: boolean): void {
    this.awaitingSave = false;
    if (!success) {
      const mode = this.pending;
      this.state = "error";
      if (mode && closePromptAbortsQuit(mode, "save-failed")) {
        this.pending = undefined;
        this.onQuitAborted();
      }
      return;
    }
    this.state = "saved";
    this.finish(this.pending);
  }

  // Keeping the last saved draft is not a save: a page closed to the tray still
  // holds the edit, so `state` stays as reported and a later quit asks again.
  private finish(mode: WindowClosePromptMode | undefined): void {
    this.pending = undefined;
    if (resolveCloseCompletion(mode) === "hide") {
      hideWindowToTray(this.window);
      return;
    }
    // The prevented close already cancelled the original quit; quit again so
    // macOS exits too (its window-all-closed handler never quits). The agent kept
    // running behind the prompt, so that quit must flush the transcript again.
    resetQuitFlush();
    this.forceClose = true;
    this.quitApp();
  }

  private async prompt(mode: WindowClosePromptMode): Promise<void> {
    if (this.window.isDestroyed()) return;
    if (this.prompting) {
      // A quit (tray, Cmd+Q, update install) while the close-to-tray prompt is
      // open: preventing this close already cancelled that quit, and the open
      // prompt keeps its meaning, so finish the cancellation like a cancelled
      // quit prompt would. Otherwise quit state stays set and a later close
      // quits (Windows) or destroys the window (macOS) without a quit flush.
      if (mode === "quit" && this.pending !== "quit") this.onQuitAborted();
      return;
    }
    this.prompting = true;
    this.pending = mode;
    // Quitting from the tray: the window (and the edit this asks about) is hidden.
    if (mode === "quit") this.window.show();
    try {
      const failed = this.state === "error";
      const hiding = mode === "hide";
      const result = await dialog.showMessageBox(this.window, {
        type: failed ? "error" : "warning",
        title: failed ? "本地自动保存失败" : "还有修改尚未保存",
        message: failed
          ? hiding
            ? "最近的简历修改没有成功保存到本机，直接关闭窗口可能丢失内容"
            : "最近的简历修改没有成功保存到本机，直接退出可能丢失内容"
          : hiding
            ? "是否先把当前简历修改保存到本机再关闭窗口？"
            : "是否先把当前简历修改保存到本机再退出？",
        detail: failed
          ? "建议返回应用重试；也可以仅保留最后一次成功保存的本地草稿"
          : "简历库保存和 PDF 导出不影响本地自动草稿",
        buttons: hiding
          ? ["保存本地草稿并关闭到托盘", "保留上次本地草稿并关闭到托盘", "取消"]
          : ["保存本地草稿并退出", "保留上次本地草稿并退出", "取消"],
        defaultId: 0,
        cancelId: 2,
        noLink: true,
      });
      if (result.response === 0) {
        if (this.rendererGone || this.window.webContents.isDestroyed()) {
          this.completeSave(false);
        } else {
          // An earlier save may have completed (and cleared this) behind the prompt.
          this.pending = mode;
          this.awaitingSave = true;
          this.window.webContents.send("window:save-before-close");
        }
      } else if (result.response === 1) {
        this.finish(mode);
      } else {
        if (closePromptAbortsQuit(mode, "cancel")) this.onQuitAborted();
        this.pending = undefined;
      }
    } finally {
      this.prompting = false;
    }
  }
}

export function registerWindowCloseGuardIpc(
  ipcMain: IpcMain,
  guard: WindowCloseGuard,
): void {
  ipcMain.handle("window:draft-save-state", (_event, state: unknown) => {
    if (!isSaveState(state)) throw new Error("窗口保存状态无效");
    guard.report(state);
  });
  ipcMain.handle(
    "window:save-before-close-complete",
    (_event, success: unknown) => {
      if (typeof success !== "boolean") throw new Error("窗口保存结果无效");
      guard.completeSave(success);
    },
  );
}

function isSaveState(value: unknown): value is WindowDraftSaveState {
  return ["idle", "dirty", "saving", "saved", "error"].includes(String(value));
}
