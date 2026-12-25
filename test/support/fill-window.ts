import { EventEmitter } from "node:events";
import { setTimeout as delay } from "node:timers/promises";

import type { OpenField } from "../../src/browser/types.js";
import "./browser-electron-stub.js";
import { miniPage, type MiniElement, type MiniEvent, type MiniNode } from "./mini-dom.js";

const { createPageOperation } = await import("../../src/desktop/main/browser/browser-page-operation.js");
const { BrowserPageForms } = await import("../../src/desktop/main/browser/browser-page-forms.js");
const { fillPermissionOfChat } = await import("../../src/desktop/main/fill-permission.js");

const opened: Array<() => void> = [];
/** Also after a failed test: a window that waits for a press keeps the process alive. */
export const closeWindows = (): void => { for (const close of opened.splice(0)) close(); };

/** After a press the page gets this long to settle before the chat goes on. */
export const SETTLED_MS = 1_300;
export const FORM = "https://hr.example/career/apply?id=5";

export interface HandedOver { intent?: string | undefined; button?: string | undefined; ticket?: string | undefined; show: boolean }

/** One browser window with one tab, wired as in the app: the click, the chat that fills, and the buttons left to the user. */
export function fillWindow(over: { jdId?: string; /** What stands on the page besides its buttons. */ page?: MiniNode[] } = {}) {
  const draw = () => miniPage(...over.page ?? [], ...["就这份", "搞定", "职位列表"].map((text, i) => ({
    tag: "button", attrs: { type: "button", "data-fill-id": `b${i}` }, children: [text] })));
  const state = { url: FORM, page: draw(), tabId: "tab", jdId: over.jdId ?? "jd-1", facts: { form: true, notice: null as string | null } };
  const contents = Object.assign(new EventEmitter(), {
    isDestroyed: () => false, isCrashed: () => false, isLoading: () => false, getURL: () => state.url, getTitle: () => "网申",
    executeJavaScript: async (script: string) => state.page.run<unknown>(script), executeJavaScriptInIsolatedWorld: async () => null,
    focus: () => undefined,
  });
  const tab = { get id() { return state.tabId; }, view: { webContents: contents }, getState: () => ({ title: "网申", url: state.url }) };
  const tabs = { activeTab: () => tab, allTabs: () => [tab], tab: (id: string) => id === state.tabId ? tab : undefined, select: () => undefined, trail: () => [state.url] };
  const handed: HandedOver[] = [];
  const shown: string[] = [];
  /** What the list beside the chat says is left for the user, once the answers are checked. */
  const listed: OpenField[] = [];
  let operation: ReturnType<typeof createPageOperation>;
  const forms = new BrowserPageForms({
    tabs: () => tabs as never, taken: () => false, mayWrite: () => operation.operator.checkWriteAccess().ok,
    review: () => operation.operator.isReviewing() ? "running" : operation.operator.getFillLog().length > 0 ? "written" : "none",
    handOver: ({ intent, button, ticket }, show) => { handed.push({ intent, button, ticket, show }); }, changed: () => undefined,
    consent: () => operation.operator.fillConsent, focus: () => undefined,
  });
  operation = createPageOperation(
    { tabs, window: undefined, focus: () => undefined } as never, { locale: "zh-CN", theme: "light" } as never,
    { emitFillProgress(_records: unknown, reviewing: boolean, open: readonly OpenField[] = []) { if (reviewing) listed.push(...open); }, emitReviewDecision() {}, emitReviewComplete() {}, emitCaptchaDetected() {}, showApp: () => { shown.push("app"); } } as never,
    forms.link(),
  );
  const { operator } = operation;
  forms.setJobLookup(async () => ({ jdId: state.jdId, title: "测试开发", company: "蓝湖", url: "https://hr.example/career/detail?id=5" }));
  forms.guide.look = async () => undefined;
  forms.guide.view = () => ({ form: state.facts.form, notice: state.facts.notice as never });
  const chatOf = (id: string) => fillPermissionOfChat(operator, id);
  const chat = chatOf("chat");
  const sync = () => operator.fillConsent.sync((id) => tabs.tab(id)?.view.webContents.getURL());
  /** What the window does whenever the address changes: it is told of it before anything looks at the page again. */
  const arrive = (url: string, { inPage = false } = {}) => {
    state.url = url;
    if (!inPage) state.page = draw();
    sync();
    if (!inPage) contents.emit("did-navigate");
  };
  const leave = (i: number, text = ["就这份", "搞定", "职位列表"][i]!) =>
    forms.leaveToUser({ tabId: state.tabId, origin: new URL(state.url).origin, webContents: contents as never }, { fillId: `b${i}`, text, place: "bottom" });
  /** A real press of the user. The window hears of it before the page does. */
  const pressOn = (element: MiniElement, { byUser = true, types = ["pointerdown", "click"] } = {}) => {
    if (byUser) contents.emit("before-mouse-event", {}, { type: "mouseDown", clickCount: 1 });
    for (const type of types) element.dispatchEvent(Object.assign(new (state.page.document.defaultView.Event)(type), { isTrusted: true }) as MiniEvent);
  };
  const press = (i: number, how?: Parameters<typeof pressOn>[1]) => pressOn(state.page.document.querySelector(`[data-fill-id="b${i}"]`)!, how);
  opened.push(() => { forms.closed(); operation.review.dispose(); });
  return {
    state, contents, forms, operation, operator, consent: operator.fillConsent, chat, chatOf, handed, shown, listed, arrive, leave, press, pressOn, sync,
    open: () => operator.checkWriteAccess().ok,
    /** The user clicks on "fill in this form" and the chat takes it up. */
    async start(stop = new AbortController()) {
      forms.fill();
      await soon();
      chat.take(handed.at(-1)?.ticket, stop.signal);
      return stop;
    },
  };
}

/** Long enough for what is already on its way, far too short for the next look at the page. */
export const soon = (): Promise<void> => delay(5);
