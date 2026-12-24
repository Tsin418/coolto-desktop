import type { OnBeforeRequestListenerDetails, Session, WebContents } from "electron";

import { addressActs, addressOnlyKeeps, createsApplication, readSends, requestSends } from "../../../browser/acting-address.js";
import { bodySends } from "../../../browser/request-body.js";
import { runPageScript } from "./browser-page-script.js";
import {
  buildArmedScript, buildArmScript, buildStoppedScript, buildTypingScript, USERS_MS, type SendGuardMode,
} from "./browser-send-guard-script.js";

const ASK_PAGE_MS = 1_000;

const guards = new WeakMap<WebContents, BrowserSendGuard>();
const watched = new WeakMap<Session, Set<BrowserSendGuard>>();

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
  #mode: SendGuardMode = "write";
  #stopped = false;
  #userAt = Number.NEGATIVE_INFINITY;

  public constructor(private readonly contents: WebContents) {
    // Test doubles may be plain objects; real WebContents always have both.
    contents.on?.("before-input-event", (_event, input) => { if (/keydown/iu.test(input.type)) this.#user(); });
    contents.on?.("before-mouse-event", (_event, mouse) => { if (mouse.type === "mouseDown") this.#user(); });
    contents.on?.("will-navigate", (event, url) => {
      if (this.holdsBack(url)) event.preventDefault();
    });
    if (!contents.session?.webRequest) return;
    const tabs = watchRequests(contents.session);
    tabs.add(this);
    contents.once?.("destroyed", () => tabs.delete(this));
  }

  /** Whether the page must not open this address now, here or in a new tab. */
  public holdsBack(url: string): boolean {
    if (!this.#isArmed() || !addressActs(url)) return false;
    this.#stopped = true;
    return true;
  }

  /** Whether a request hands in the application, as far as its address and its body tell. */
  public judges(details: OnBeforeRequestListenerDetails): boolean {
    const { method, url, resourceType } = details;
    // Opening a page is judged before it starts, where it can be held back without losing the form.
    if (["mainFrame", "stylesheet", "font", "webSocket"].includes(resourceType)) return false;
    if (resourceType === "script") return /[?&](?:callback|jsonp\w*|cb)=/iu.test(url) && readSends(url);
    if (/^GET$/iu.test(method)) return resourceType === "subFrame" ? addressActs(url) : readSends(url);
    const body = sentBody(details);
    return requestSends(method, url) || bodySends(body) || this.#mode === "write" && createsApplication(method, url, body);
  }

  /** Whether a worker sent this for the page here. The user may be sending something in another tab of the same site. */
  public ownsWorker({ referrer }: OnBeforeRequestListenerDetails): boolean {
    if (!this.#isArmed() || !referrer) return false;
    try {
      const [from, page] = [new URL(referrer), new URL(this.contents.getURL())];
      return from.origin === page.origin && (/\.m?js$/u.test(from.pathname) || from.pathname + from.search === page.pathname + page.search);
    } catch { return false; }
  }

  /** Before every write and click. */
  public async arm(mode: SendGuardMode): Promise<void> {
    this.#armed = true;
    this.#mode = mode;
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

function watchRequests(session: Session): Set<BrowserSendGuard> {
  const known = watched.get(session);
  if (known) return known;
  const tabs = new Set<BrowserSendGuard>();
  watched.set(session, tabs);
  session.webRequest.onBeforeRequest({ urls: ["<all_urls>"] }, (details, callback) => {
    const guard = details.webContents ? guards.get(details.webContents) : [...tabs].find((tab) => tab.ownsWorker(details));
    if (!guard?.judges(details)) return callback({});
    void guard.mustStop().then((stop) => callback(stop ? { cancel: true } : {}));
  });
  return tabs;
}
