import type { WebContents } from "electron";
import type { ButtonPlace } from "./browser-click-target.js";

import type { BrowserFieldWriteRecord, OpenField } from "../../../browser/types.js";

export interface ActiveTabContext {
  tabId: string;
  origin: string | null;
  webContents: WebContents;
}
export interface ActiveTabResolver {
  /** 返回当前活跃标签的执行上下文；无活跃标签或浏览器未打开时抛错。 */
  resolve(): ActiveTabContext;
  /** 窗口内全部标签页 id，用于发现点击新开的后台标签页。 */
  openTabIds?(): string[];
  /** Opens an address in the active tab, as typing it would. */
  navigate?(url: string): void;
}
export interface ReviewStarter {
  /** 由 BrowserWindowManager 提供：给定 fillLog 后注入 Overlay 并开启轮询。 */
  start(records: BrowserFieldWriteRecord[], openFields: readonly OpenField[]): Promise<void>;
}
/** A button the user is asked to press. Its words are page data. */
export interface LeftButton {
  fillId: string; text: string; place?: ButtonPlace | undefined;
  /** Not a button but a question: done once the user has chosen an answer, whichever it is. `text` is what is asked. */
  answers?: boolean;
  /** The user has dealt with the question. `options`: the ids of all its options. */
  answered?(options?: readonly string[]): void;
}
export interface WriteAccessLifecycle {
  onGranted(): void;
  onRevoked(): void;
  /** Something was filled in: the user can see it in the chat, and stop there. */
  onWritten?(): void;
  /**
   * A button is left to the user, as it is none the assistant may press. Returns whether the page now
   * shows which one it is and the chat goes on by itself once it was pressed.
   */
  onLeftToUser?: ((ctx: ActiveTabContext, button: LeftButton) => boolean) | undefined;
  /** The button to the next page is left to the user, and nothing on this page waits for a review. */
  onNextLeft?: (() => void) | undefined;
  /** What was written is about to be checked on the page of this tab. */
  onReview?(tabId: string | null): void;
  /** A fill has something for the user in the main window. */
  onAttention?(): void;
  /** The answer that was filling is over. */
  onFillEnded?(more: boolean): void;
  /** The user stopped the filling, here or in the chat. */
  onStopped?(): void;
  /** Whether the page of this tab follows the user's press on a button that was left to them. */
  ledByUser?(tabId: string): boolean;
  /** Whether a button on the page of this tab still waits for the user. */
  waitsOnPage?(tabId: string): boolean;
}
export interface FilePicker {
  pick(options: { accept: string; multiple: boolean }): Promise<string[]>;
}
