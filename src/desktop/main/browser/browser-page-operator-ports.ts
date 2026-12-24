import type { WebContents } from "electron";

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
export interface WriteAccessLifecycle {
  onGranted(): void;
  onRevoked(): void;
  /** Something was filled in: the user can see it in the chat, and stop there. */
  onWritten?(): void;
  /** The button to the next page is left to the user, and nothing on this page waits for a review. */
  onNextLeft?: (() => void) | undefined;
  /** What was written is about to be checked on the page of this tab. */
  onReview?(tabId: string | null): void;
  /** A fill has something for the user in the main window. */
  onAttention?(): void;
  /** The answer that was filling is over. */
  onFillEnded?(more: boolean): void;
}
export interface FilePicker {
  pick(options: { accept: string; multiple: boolean }): Promise<string[]>;
}
