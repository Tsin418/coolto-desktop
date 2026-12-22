import { app, dialog, type BrowserWindow, type IpcMain } from "electron";

import type { WindowDraftSaveState } from "../shared/types.js";
import { resetQuitFlush, setQuitHold } from "./quit-flush.js";
import { unsavedResumePrompt, type WindowCloseRules } from "./window-close-dialogs.js";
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
  "window:quit",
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
  /** The page was asked about unsaved input and has none, so the next quit goes through. */
  private pageAgreed = false;

  public constructor(
    private readonly window: BrowserWindow,
    private readonly shouldHide: () => boolean = () => true,
    private readonly onQuitAborted: () => void = () => {},
    private readonly quitApp: () => void = () => app.quit(),
    private readonly rules?: WindowCloseRules,
  ) {
    window.on("close", (event) => {
      const action = resolveWindowCloseAction({
        forceClose: this.forceClose,
        quitting: !this.shouldHide(),
        draftState: this.state,
      });
      if (action === "allow") return;
      event.preventDefault();
      if (action !== "prompt-quit" && this.rules?.closeQuits()) {
        // An ordinary quit, which asks about unsaved work itself.
        this.quitApp();
        return;
      }
      if (action === "hide") {
        this.hide();
        return;
      }
      void this.prompt(action === "prompt-hide" ? "hide" : "quit");
    });
    setQuitHold(() => {
      if (window.isDestroyed()) return false;
      if (resolveWindowCloseAction({
        forceClose: this.forceClose, quitting: true, draftState: this.state,
      }) !== "prompt-quit") return this.askPage();
      // After every before-quit listener ran, so an abort is the last word on it.
      queueMicrotask(() => void this.prompt("quit"));
      return true;
    });
    // 页面 beforeunload（如经历页有未保存修改）静默拦下关闭时，本次退出已被取消；
    // 复位退出状态，否则之后点关闭按钮会直接关窗/退出，而不是收进托盘。
    // 从托盘退出时窗口是隐藏的：显示出来，让用户看到是哪处修改拦下了退出。
    window.webContents.on("will-prevent-unload", () => {
      // Read before the reset: a page that blocks a reload must not offer to quit.
      this.quitBlocked(!this.shouldHide());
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

  /** Quits after the page that blocked the last attempt has let go of its edits. */
  public quit(): void {
    this.quitApp();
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

  /** Returns true while the page is asked; a page without unsaved input then quits by itself. */
  private askPage(): boolean {
    const pageAgreed = this.pageAgreed;
    this.pageAgreed = false;
    if (pageAgreed || this.rendererGone || !this.rules) return false;
    void this.rules.pageBlocksQuit().catch(() => false).then((blocks) => {
      if (blocks && !this.window.isDestroyed()) return this.quitBlocked(true);
      this.pageAgreed = true;
      this.quitApp();
    });
    return true;
  }

  private quitBlocked(quitting: boolean): void {
    this.forceClose = false;
    this.pending = undefined;
    this.onQuitAborted();
    this.window.show();
    if (quitting) this.window.webContents.send("window:quit-blocked");
  }

  private hide(): void {
    const answer = this.rules?.firstClose();
    if (!answer) {
      hideWindowToTray(this.window);
      return;
    }
    if (this.prompting) return;
    this.prompting = true;
    void answer.catch(() => "stay" as const).then((choice) => {
      this.prompting = false;
      if (this.window.isDestroyed()) return;
      if (choice === "hide") hideWindowToTray(this.window);
      else if (choice === "quit") this.quitApp();
    });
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
      const result = await dialog.showMessageBox(
        this.window, unsavedResumePrompt(mode, this.state === "error"),
      );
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
  ipcMain.handle("window:quit", () => guard.quit());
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
