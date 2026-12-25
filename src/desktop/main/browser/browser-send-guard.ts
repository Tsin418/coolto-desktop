import type { OnBeforeRequestListenerDetails, Session, WebContents } from "electron";

import { addressActs, addressOnlyKeeps, createsApplication, readSends, requestSends, requestTells } from "../../../browser/acting-address.js";
import type { PageHeldBack } from "../../../browser/types.js";
import { bodySends } from "../../../browser/request-body.js";
import { runPageScript } from "./browser-page-script.js";
import {
  buildArmedScript, buildArmScript, buildFormFramesScript, buildHeldScript, buildStoppedScript, buildTypingScript, USERS_MS,
  type SendGuardMode,
} from "./browser-send-guard-script.js";

const ASK_PAGE_MS = 1_000;
/** How long a page is kept from leaving after an answer or a look. Later it may, for example, sign the user out. */
const STAYS_MS = 30_000;
/** Looking at a page does not get in the way of what the user just sent, which may take the page a while. */
const USERS_WHILE_READING_MS = 5_000;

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
  #held: PageHeldBack | undefined;
  /** The address the pressed link itself leads to. */
  #to = "";
  #staysUntil = 0;
  #formFrames: ReadonlySet<string> = new Set();
  #userAt = Number.NEGATIVE_INFINITY;

  public constructor(private readonly contents: WebContents) {
    // Test doubles may be plain objects; real WebContents always have both.
    contents.on?.("before-input-event", (_event, input) => { if (/keydown/iu.test(input.type)) this.#user(); });
    contents.on?.("before-mouse-event", (_event, mouse) => { if (mouse.type === "mouseDown") this.#user(); });
    contents.on?.("will-navigate", (event, url) => {
      if (this.holdsBack(url, "page")) event.preventDefault();
    });
    contents.on?.("will-frame-navigate", (details) => {
      const from = details.isMainFrame ? "" : details.frame?.url ?? "";
      if (this.#formFrames.has(from) && this.holdsBack(details.url, "page", from)) details.preventDefault();
    });
    // What was pressed on the last page says nothing about the next one.
    contents.on?.("did-navigate", () => { this.#staysUntil = 0; });
    if (!contents.session?.webRequest) return;
    const tabs = watchRequests(contents.session);
    tabs.add(this);
    contents.once?.("destroyed", () => tabs.delete(this));
  }

  /** Whether the page must not open this address now, here or in a new tab. */
  public holdsBack(url: string, what: "page" | "window" = "window", from = urlOf(this.contents)): boolean {
    if (!this.#isArmed()) return false;
    if (addressActs(url)) {
      this.#stopped = true;
      return true;
    }
    if (Date.now() >= this.#staysUntil || samePage(url, this.#to)) return false;
    // Some pages send themselves back to their server to fill the next list.
    if (this.#mode === "answer" && what === "page" && samePage(url, from)) return false;
    this.#held = { what, address: url };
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
    return requestSends(method, url) || bodySends(body) || this.#mode !== "click" && (createsApplication(method, url, body) || requestTells(method, url));
  }

  /** Whether a worker sent this for the page here. The user may be sending something in another tab of the same site. */
  public ownsWorker({ referrer }: OnBeforeRequestListenerDetails): boolean {
    if (!this.#isArmed() || !referrer) return false;
    try {
      const [from, page] = [new URL(referrer), new URL(this.contents.getURL())];
      return from.origin === page.origin && (/\.m?js$/u.test(from.pathname) || from.pathname + from.search === page.pathname + page.search);
    } catch { return false; }
  }

  /** Before every write and click. `to`: where the pressed link leads. */
  public async arm(mode: SendGuardMode, to = ""): Promise<void> {
    const stays = mode === "answer" || mode === "look";
    this.#armed = true;
    this.#mode = mode;
    this.#to = to;
    this.#staysUntil = stays ? Date.now() + STAYS_MS : 0;
    await this.#ask(buildArmScript(mode));
    const frames = stays ? await this.#ask(buildFormFramesScript()) : [];
    this.#formFrames = new Set(Array.isArray(frames) ? frames.map(String) : []);
  }

  /** Before looking at a page, which scrolls it. What the page is held to by the last press stays as it is. */
  public async armToRead(): Promise<void> {
    if (this.#armed && Date.now() < this.#staysUntil || Date.now() - this.#userAt < USERS_WHILE_READING_MS) return;
    await this.arm("write");
  }

  /** Whether the page tried to send something since the last look. */
  public async takeStopped(): Promise<boolean> {
    const stopped = await this.#ask(buildStoppedScript()) === true || this.#stopped;
    this.#stopped = false;
    return stopped;
  }

  /** What else the page was kept from since the last look: it would have left, or sent some other form. */
  public async takeHeld(): Promise<PageHeldBack | undefined> {
    const form = await this.#ask(buildHeldScript()) === true;
    const held = this.#held;
    this.#held = undefined;
    return held ?? (form ? { what: "form" } : undefined);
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

function samePage(one: string, other: string): boolean {
  try {
    const [a, b] = [new URL(one), new URL(other)];
    return a.origin === b.origin && a.pathname === b.pathname;
  } catch { return false; }
}

function urlOf(contents: WebContents): string {
  try { return contents.getURL(); } catch { return ""; }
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
