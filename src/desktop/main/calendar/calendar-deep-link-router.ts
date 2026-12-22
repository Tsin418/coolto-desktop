import { app, type BrowserWindow } from "electron";
import { ownsCooltoLinks } from "../app-identity.js";
import { parseCalendarDeepLink, type CalendarTarget } from "./calendar-deep-link.js";

export class CalendarDeepLinkRouter {
  #pending: CalendarTarget | null = null;

  public constructor(private readonly window: () => BrowserWindow | undefined) {}

  public listen(): void {
    app.on("open-url", (event, url) => {
      event.preventDefault();
      this.#accept(url);
    });
    if (ownsCooltoLinks(app)) app.setAsDefaultProtocolClient("coolto");
  }

  public acceptArguments(arguments_: readonly string[]): void {
    const url = arguments_.find((value) => value.startsWith("coolto://"));
    if (url) this.#accept(url);
  }

  /** Delivers a link that arrived while the page was loading or reloading. */
  public attach(window: BrowserWindow): void {
    window.webContents.on("did-stop-loading", () => this.flush());
  }

  public flush(): void {
    if (!this.#pending) return;
    const window = this.window();
    if (!window || window.isDestroyed() || window.webContents.isLoadingMainFrame()) return;
    window.webContents.send("calendar:open-interview", this.#pending);
    this.#pending = null;
  }

  #accept(url: string): void {
    const target = parseCalendarDeepLink(url);
    if (!target) return;
    this.#pending = target;
    const window = this.window();
    if (window?.isMinimized()) window.restore();
    window?.show();
    window?.focus();
    this.flush();
  }
}
