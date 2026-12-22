import type { BrowserPermissionNotice } from "../../shared/types.js";
import { onBrowserPermissionDenied } from "./browser-session.js";

/** Sites ask again on every page. One notice per site and permission is enough. */
export class BrowserPermissionStatusBridge {
  #notice: BrowserPermissionNotice | null = null;
  readonly #told = new Set<string>();
  readonly #unsubscribe: () => void;

  public constructor(changed: () => void) {
    this.#unsubscribe = onBrowserPermissionDenied((event) => {
      const key = `${event.permission} ${event.origin ?? ""}`;
      if (this.#told.has(key)) return;
      this.#told.add(key);
      this.#notice = { ...event, createdAt: new Date().toISOString() };
      changed();
    });
  }

  /** The notice belongs to the site that asked, not to the page opened after it. */
  public get(pageUrl: string | null | undefined): BrowserPermissionNotice | null {
    const notice = this.#notice;
    if (!notice || (notice.origin && originOf(pageUrl) !== notice.origin)) return null;
    return { ...notice };
  }

  public dismiss(): void {
    this.#notice = null;
  }

  public dispose(): void {
    this.#unsubscribe();
    this.#notice = null;
  }
}

function originOf(url: string | null | undefined): string | null {
  try { return new URL(url ?? "").origin; } catch { return null; }
}
