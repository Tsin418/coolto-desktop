import type { WebContents } from "electron";

import type { ButtonPlace } from "./browser-click-target.js";
import { revealPageField } from "./browser-field-reveal.js";
import { buildMarkScript, type MarkState } from "./browser-left-marks-script.js";
import type { LeftButton } from "./browser-page-operator-ports.js";
import { runPageScript } from "./browser-page-script.js";

export interface LeftButtonsPorts {
  /** The user has dealt with every button of this page. `last`: the words of the one pressed last. */
  done(tabId: string, last: string): void;
  /** After every look, also when nothing changed. */
  looked(): void;
}
export interface LeftButtonView { text: string; place?: ButtonPlace | undefined; count: number }

interface LeftOnPage {
  contents: WebContents;
  buttons: LeftButton[];
  last: string;
  /** The user pressed or typed something in this page since a button was left. */
  touched: boolean;
  /** Looks in a row at which a button was not there. */
  missed: Map<string, number>;
  /** A button the user is just pressing: the page may be gone before the press is seen as done. */
  downAt: number;
  release(): void;
}

const LOOK_EVERY_MS = 1_000;
/** Soon after the mouse goes down, while the page is still there, and once the press is over. */
const LOOK_AFTER_PRESS_MS = [30, 400];
const LOOKS_UNTIL_GONE = 3;
const PRESS_LEADS_ON_MS = 5_000;

/**
 * The buttons of a page that the assistant does not press. They stay framed on the page until the user
 * has pressed them, all of them behind one notice, and then the chat goes on by itself.
 */
export class BrowserLeftButtons {
  readonly #tabs = new Map<string, LeftOnPage>();
  #timer: ReturnType<typeof setInterval> | undefined;

  public constructor(private readonly ports: LeftButtonsPorts) {}

  public add(tabId: string, contents: WebContents, button: LeftButton): void {
    let page = this.#tabs.get(tabId);
    if (page && page.contents !== contents) { this.drop(tabId); page = undefined; }
    if (!page) {
      page = { contents, buttons: [], last: "", touched: false, missed: new Map(), downAt: 0, release: () => undefined };
      this.#tabs.set(tabId, page);
      this.#listen(tabId, page);
    }
    // Trying the same button again asks for nothing new.
    if (!page.buttons.some(({ fillId, text }) => fillId === button.fillId || (text !== "" && text === button.text))) page.buttons.push(button);
    this.#timer ??= setInterval(() => { for (const id of this.#tabs.keys()) void this.look(id); }, LOOK_EVERY_MS);
    this.#timer.unref?.();
    void this.look(tabId);
    this.ports.looked();
  }

  /** The button to press next, and how many wait. */
  public first(tabId: string): LeftButtonView | undefined {
    const buttons = this.#tabs.get(tabId)?.buttons ?? [];
    return buttons[0] && { text: buttons[0].text, place: buttons[0].place, count: buttons.length };
  }

  /** Scrolls to it. */
  public async show(tabId: string): Promise<void> {
    const page = this.#tabs.get(tabId);
    if (page?.buttons[0]) await revealPageField(page.contents, page.buttons[0].fillId);
  }

  /** The user says that they are done, or wants to hear no more of it. Returns the words of the last button. */
  public drop(tabId: string): string {
    const page = this.#tabs.get(tabId);
    if (!page) return "";
    this.#tabs.delete(tabId);
    page.release();
    if (!page.contents.isDestroyed()) void runPageScript(page.contents, buildMarkScript([])).catch(() => undefined);
    if (this.#tabs.size === 0) { clearInterval(this.#timer); this.#timer = undefined; }
    this.ports.looked();
    return page.buttons.at(-1)?.text ?? page.last;
  }

  public stop(): void { for (const tabId of [...this.#tabs.keys()]) this.drop(tabId); }

  /** Frames the buttons again where the page drew them anew, and sees which of them were pressed. */
  public async look(tabId: string): Promise<void> {
    const page = this.#tabs.get(tabId);
    if (!page) return;
    if (page.contents.isDestroyed()) { this.drop(tabId); return; }
    const marks = await runPageScript<MarkState[] | null>(page.contents, buildMarkScript(page.buttons.map(({ fillId, text }) => ({ id: fillId, text }))))
      .catch(() => null);
    if (!Array.isArray(marks) || this.#tabs.get(tabId) !== page) return;
    let pressed = false;
    for (const button of [...page.buttons]) {
      const mark = marks.find(({ id }) => id === button.fillId);
      if (!mark) continue;
      if (mark.down) page.downAt = Date.now();
      const missed = mark.found ? 0 : (page.missed.get(button.fillId) ?? 0) + 1;
      page.missed.set(button.fillId, missed);
      const isDone = mark.pressed || (mark.down && !mark.found);
      if (!isDone && missed < LOOKS_UNTIL_GONE) continue;
      // The user may also have closed the window it stood in.
      pressed ||= isDone || page.touched;
      page.buttons = page.buttons.filter((other) => other !== button);
      page.last = button.text;
    }
    if (page.buttons.length === 0) this.#finish(tabId, page, pressed);
    else this.ports.looked();
  }

  #finish(tabId: string, page: LeftOnPage, byUser: boolean): void {
    this.drop(tabId);
    if (byUser) this.ports.done(tabId, page.last);
  }

  #listen(tabId: string, page: LeftOnPage): void {
    const { contents } = page;
    const onPress = (): void => {
      page.touched = true;
      for (const wait of LOOK_AFTER_PRESS_MS) setTimeout(() => { void this.look(tabId); }, wait).unref?.();
    };
    const onMouse = (_event: unknown, mouse: { type: string }): void => { if (mouse.type === "mouseDown") onPress(); };
    const onKey = (_event: unknown, input: { type: string; key?: string }): void => { if (/keydown/iu.test(input.type) && ["Enter", " "].includes(input.key ?? "")) onPress(); };
    // Another page is there. It came from the press of the last button, or has nothing to do with it.
    const onLeave = (): void => {
      page.last = page.buttons[0]?.text ?? page.last;
      this.#finish(tabId, page, Date.now() - page.downAt < PRESS_LEADS_ON_MS);
    };
    contents.on?.("before-mouse-event", onMouse as never);
    contents.on?.("before-input-event", onKey as never);
    contents.on?.("did-navigate", onLeave);
    page.release = () => {
      contents.off?.("before-mouse-event", onMouse as never);
      contents.off?.("before-input-event", onKey as never);
      contents.off?.("did-navigate", onLeave);
    };
  }
}
