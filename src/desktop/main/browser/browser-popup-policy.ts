import type { Event as ElectronEvent, Input, MouseInputEvent } from "electron";

/** 用户手势后多久内由页面打开的新标签仍算用户发起（前台打开）。 */
export const POPUP_GESTURE_WINDOW_MS = 1_000;
/** 无用户手势的脚本弹窗：每个窗口在滑动时间窗内最多开这么多后台标签，超出直接拒绝。 */
export const SCRIPT_POPUP_LIMIT = 5;
export const SCRIPT_POPUP_WINDOW_MS = 10_000;

/** window.open / target=_blank 打开新标签时附带的来源信息；右键菜单等宿主动作不带此参数。 */
export interface BrowserPagePopup {
  /** 打开前 POPUP_GESTURE_WINDOW_MS 内该页面收到过真实鼠标/键盘输入。 */
  gesture: boolean;
}

type KeyListener = (event: ElectronEvent, input: Input) => void;
type MouseListener = (event: ElectronEvent, mouse: MouseInputEvent) => void;

export interface BrowserGestureContents {
  isDestroyed(): boolean;
  on(event: "before-input-event", listener: KeyListener): unknown;
  on(event: "before-mouse-event", listener: MouseListener): unknown;
  off(event: "before-input-event", listener: KeyListener): unknown;
  off(event: "before-mouse-event", listener: MouseListener): unknown;
}

/**
 * Electron 把每个 window.open() 都交给 setWindowOpenHandler，即使页面没有用户激活。
 * 这里记录真实输入时间；一次手势只放行一个前台弹窗（与 Chromium 消费瞬时激活一致）。
 */
export class BrowserPageGesture {
  #lastInputAt = Number.NEGATIVE_INFINITY;
  readonly #detach: () => void;

  public constructor(contents: BrowserGestureContents) {
    const onKey: KeyListener = (_event, input) => {
      if (input.type === "keyDown" || input.type === "rawKeyDown") this.#lastInputAt = Date.now();
    };
    const onMouse: MouseListener = (_event, mouse) => {
      if (mouse.type === "mouseDown" || mouse.type === "mouseUp") this.#lastInputAt = Date.now();
    };
    contents.on("before-input-event", onKey);
    contents.on("before-mouse-event", onMouse);
    this.#detach = () => {
      if (contents.isDestroyed()) return;
      contents.off("before-input-event", onKey);
      contents.off("before-mouse-event", onMouse);
    };
  }

  /** 是否有新鲜手势；有则消费掉，同一手势里的后续弹窗只能进后台。 */
  public consume(): boolean {
    const fresh = Date.now() - this.#lastInputAt <= POPUP_GESTURE_WINDOW_MS;
    if (fresh) this.#lastInputAt = Number.NEGATIVE_INFINITY;
    return fresh;
  }

  public dispose(): void { this.#detach(); }
}

/** 脚本弹窗预算按窗口共享：弹出的标签再弹窗也扣同一份额度，链式弹窗无法倍增。 */
export class BrowserScriptPopupBudget {
  readonly #openedAt: number[] = [];

  public tryTake(): boolean {
    const now = Date.now();
    while (this.#openedAt.length > 0 && now - this.#openedAt[0]! >= SCRIPT_POPUP_WINDOW_MS) {
      this.#openedAt.shift();
    }
    if (this.#openedAt.length >= SCRIPT_POPUP_LIMIT) return false;
    this.#openedAt.push(now);
    return true;
  }
}
