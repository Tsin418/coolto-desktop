import { setTimeout as delay } from "node:timers/promises";

import type { WebContents } from "electron";

import type { ButtonPlace } from "./browser-click-target.js";
import { revealPageField } from "./browser-field-reveal.js";
import { buildMarkScript, buildPressScript, type MarkPress, type MarkState } from "./browser-left-marks-script.js";
import type { LeftButton } from "./browser-page-operator-ports.js";
import { runPageScript } from "./browser-page-script.js";
import { BrowserUserLead } from "./browser-user-lead.js";

export interface LeftButtonsPorts {
  /** The user has dealt with every button of this page. `last`: the words of the one pressed last.
   * `seen`: a press of the user on one of them was seen, not only that they are gone. */
  done(tabId: string, last: string, seen: boolean): void;
  /** After every look, also when nothing changed. */
  looked(): void;
}
export interface LeftButtonView { text: string; place?: ButtonPlace | undefined; /** It is a question. */ answers?: boolean; count: number }

interface LeftOnPage {
  contents: WebContents;
  buttons: LeftButton[];
  last: string;
  /** The user pressed or typed something in this page since a button was left. */
  touched: boolean;
  /** Looks in a row at which a button was not there. */
  missed: Map<string, number>;
  /** The buttons that the user was seen to press. */
  pressed: Set<string>;
  /** The options of the questions that wait. */
  options: Map<string, readonly string[]>;
  /** Nothing is asked of the page any more. */
  over: AbortController;
  release(): void;
}

const LOOK_EVERY_MS = 1_000;
/** Soon after the mouse goes down, while the page is still there, and once the press is over. */
const LOOK_AFTER_PRESS_MS = [30, 400];
const LOOKS_UNTIL_GONE = 3;
const WAITS_FOR_PRESS_MS = 60_000;

/**
 * The buttons of a page that the assistant does not press. They stay framed on the page until the user
 * has pressed them, all of them behind one notice, and then the chat goes on by itself.
 */
export class BrowserLeftButtons {
  readonly #tabs = new Map<string, LeftOnPage>();
  #timer: ReturnType<typeof setInterval> | undefined;

  public constructor(private readonly ports: LeftButtonsPorts, private readonly lead = new BrowserUserLead()) {}

  public add(tabId: string, contents: WebContents, button: LeftButton): void {
    let page = this.#tabs.get(tabId);
    if (page && page.contents !== contents) { this.drop(tabId); page = undefined; }
    if (!page) {
      page = { contents, buttons: [], last: "", touched: false, missed: new Map(), pressed: new Set(), options: new Map(), over: new AbortController(), release: () => undefined };
      this.#tabs.set(tabId, page);
      this.#listen(tabId, page);
      void this.#hearPresses(tabId, page);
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
    return buttons[0] && { text: buttons[0].text, place: buttons[0].place, ...(buttons[0].answers ? { answers: true } : {}), count: buttons.length };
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

  /** The user says that everything left here is dealt with. */
  public dealtWith(tabId: string): string {
    const page = this.#tabs.get(tabId);
    for (const button of page?.buttons ?? []) button.answered?.(page?.options.get(button.fillId));
    return this.drop(tabId);
  }

  /** The user led the tab elsewhere by other means: what is gone from the page now was not pressed. */
  public elsewhere(tabId: string): void {
    this.lead.forget(tabId);
    const page = this.#tabs.get(tabId);
    if (page) page.touched = false;
  }

  public stop(): void { for (const tabId of [...this.#tabs.keys()]) this.drop(tabId); }

  /** Frames the buttons again where the page drew them anew, and sees which of them were pressed. */
  public async look(tabId: string): Promise<void> {
    const page = this.#tabs.get(tabId);
    if (!page) return;
    if (page.contents.isDestroyed()) { this.drop(tabId); return; }
    const marks = await runPageScript<MarkState[] | null>(page.contents, buildMarkScript(page.buttons.map(({ fillId, text, answers }) => ({ id: fillId, text, ...(answers ? { answers } : {}) }))))
      .catch(() => null);
    if (!Array.isArray(marks) || this.#tabs.get(tabId) !== page) return;
    let pressed = false;
    for (const button of [...page.buttons]) {
      const mark = marks.find(({ id }) => id === button.fillId);
      if (!mark) continue;
      if (mark.options) page.options.set(button.fillId, mark.options);
      // Only the page knows which button it was, and only the window whether the user pressed anything.
      if (mark.at && this.lead.pressed(tabId, mark.at)) page.pressed.add(button.fillId);
      const missed = mark.found ? 0 : (page.missed.get(button.fillId) ?? 0) + 1;
      page.missed.set(button.fillId, missed);
      // What is chosen from a list is pressed beside the field.
      const isUsed = page.pressed.has(button.fillId) || button.answers === true && page.touched;
      const isDone = isUsed && (mark.pressed || !mark.found && !button.answers);
      if (!isDone && missed < LOOKS_UNTIL_GONE) continue;
      if (isDone) button.answered?.(mark.options);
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
    if (byUser) this.ports.done(tabId, page.last, page.pressed.size > 0);
  }

  /** A press can open another page before the next look, so the page tells of it the moment it begins. */
  async #hearPresses(tabId: string, page: LeftOnPage): Promise<void> {
    let count = 0;
    while (this.#tabs.get(tabId) === page && !page.contents.isDestroyed()) {
      const press = await runPageScript<MarkPress | null>(page.contents, buildPressScript(count), { timeoutMs: WAITS_FOR_PRESS_MS, signal: page.over.signal })
        .catch(() => null);
      if (this.#tabs.get(tabId) !== page) return;
      if (typeof press?.count === "number" && press.count > count) {
        count = press.count;
        if (this.lead.pressed(tabId, press.at)) page.pressed.add(press.id);
      } else await delay(LOOK_EVERY_MS, undefined, { ref: false });
    }
  }

  #listen(tabId: string, page: LeftOnPage): void {
    const { contents } = page;
    this.lead.heed(tabId, contents);
    const onPress = (): void => {
      page.touched = true;
      for (const wait of LOOK_AFTER_PRESS_MS) setTimeout(() => { void this.look(tabId); }, wait).unref?.();
    };
    const onMouse = (_event: unknown, mouse: { type: string }): void => { if (mouse.type === "mouseDown") onPress(); };
    const onKey = (_event: unknown, input: { type: string; key?: string }): void => { if (/keydown/iu.test(input.type) && /^(?:Enter| |Arrow\w+)$/u.test(input.key ?? "")) onPress(); };
    // Another page is there. It came from the press of the last button, or has nothing to do with it.
    const onLeave = (): void => {
      page.last = (page.buttons.find(({ fillId }) => page.pressed.has(fillId)) ?? page.buttons[0])?.text ?? page.last;
      this.#finish(tabId, page, this.lead.leads(tabId));
    };
    const onTouch = (_event: unknown, { type }: { type: string }): void => { if (type === "touchStart") onPress(); };
    contents.on?.("before-mouse-event", onMouse as never);
    contents.on?.("input-event", onTouch as never);
    contents.on?.("before-input-event", onKey as never);
    contents.on?.("did-navigate", onLeave);
    page.release = () => {
      page.over.abort();
      contents.off?.("before-mouse-event", onMouse as never);
      contents.off?.("input-event", onTouch as never);
      contents.off?.("before-input-event", onKey as never);
      contents.off?.("did-navigate", onLeave);
    };
  }
}
