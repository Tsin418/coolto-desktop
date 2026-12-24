import type { OnBeforeRequestListenerDetails, Session, WebContents } from "electron";

import { addressActs, addressOnlyKeeps, requestSends } from "../../../browser/acting-address.js";
import { bodySends } from "../../../browser/request-body.js";
import { runPageScript } from "./browser-page-script.js";
import {
  buildArmedScript, buildArmScript, buildStoppedScript, buildTypingScript, USERS_MS, type SendGuardMode,
} from "./browser-send-guard-script.js";

const ASK_PAGE_MS = 1_000;

const guards = new WeakMap<WebContents, BrowserSendGuard>();
const watched = new WeakSet<Session>();

export function sendGuardOf(contents: WebContents): BrowserSendGuard {
  const existing = guards.get(contents);
  if (existing) return existing;
  const guard = new BrowserSendGuard(contents);
  guards.set(contents, guard);
  return guard;
}

/**
 * Answering a question must not hand in the application. The page's own forms are held back inside
 * the page; addresses that submit are held back here, whatever the page does to open them. Both end
 * as soon as the user presses or types something in the page.
 */
export class BrowserSendGuard {
  #armed = false;
  #typing = false;
  #stopped = false;
  #userAt = Number.NEGATIVE_INFINITY;

  public constructor(private readonly contents: WebContents) {
    // Test doubles may be plain objects; real WebContents always have both.
    contents.on?.("before-input-event", (_event, input) => { if (/keydown/iu.test(input.type)) this.#user(); });
    contents.on?.("before-mouse-event", (_event, mouse) => { if (mouse.type === "mouseDown") this.#user(); });
    contents.on?.("will-navigate", (event, url) => {
      if (!this.#isArmed() || !addressActs(url)) return;
      event.preventDefault();
      this.#stopped = true;
    });
    if (contents.session?.webRequest) watchRequests(contents.session);
  }

  /** Before every write and click. */
  public async arm(mode: SendGuardMode): Promise<void> {
    this.#armed = true;
    await this.#ask(buildArmScript(mode));
  }

  /** Whether the page tried to send something since the last look. */
  public async takeStopped(): Promise<boolean> {
    const stopped = await this.#ask(buildStoppedScript()) === true || this.#stopped;
    this.#stopped = false;
    return stopped;
  }

  /** Runs key presses of the assistant, which are not the user's. */
  public async typing(press: () => void | Promise<void>): Promise<void> {
    this.#typing = true;
    await this.#ask(buildTypingScript(true));
    try { await press(); } finally {
      await this.#ask(buildTypingScript(false));
      this.#typing = false;
    }
  }

  public async mustStop(): Promise<boolean> {
    if (!this.#isArmed() && await this.#ask(buildArmedScript()) !== true) return false;
    this.#stopped = true;
    return true;
  }

  #isArmed(): boolean { return this.#armed && Date.now() - this.#userAt >= USERS_MS; }

  #user(): void {
    if (this.#typing) return;
    this.#armed = false;
    this.#userAt = Date.now();
  }

  /** A page that is leaving or stuck answers nothing; the guard here still stands. */
  #ask(script: string): Promise<unknown> {
    return runPageScript<unknown>(this.contents, script, { timeoutMs: ASK_PAGE_MS }).catch(() => undefined);
  }
}

const BODY_READ = 65_536;

/** The start of what a request carries, unless its address only keeps, checks or counts something. */
function sentBody({ method, url, uploadData }: OnBeforeRequestListenerDetails): string {
  if (/^(?:GET|HEAD|OPTIONS)$/iu.test(method) || !uploadData || addressOnlyKeeps(url)) return "";
  return uploadData.map(({ bytes }) => bytes?.subarray(0, BODY_READ).toString("utf8") ?? "").join("");
}

function watchRequests(session: Session): void {
  if (watched.has(session)) return;
  watched.add(session);
  session.webRequest.onBeforeRequest({ urls: ["<all_urls>"], types: ["xhr", "ping", "subFrame"] }, (details, callback) => {
    const guard = details.webContents && guards.get(details.webContents);
    const sends = requestSends(details.method, details.url) || details.resourceType === "subFrame" && addressActs(details.url);
    if (!guard || !sends && !bodySends(sentBody(details))) return callback({});
    void guard.mustStop().then((stop) => callback(stop ? { cancel: true } : {}));
  });
}
