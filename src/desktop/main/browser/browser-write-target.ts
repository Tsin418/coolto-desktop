import type { FillTarget } from "./browser-fill-consent.js";
import { urlOf } from "./browser-page-click.js";
import type { ActiveTabResolver } from "./browser-page-operator-ports.js";

/** The page that a permission to write would be for; nothing while no web page is open. */
export function fillTargetOf(activeTab: ActiveTabResolver): FillTarget | null {
  try {
    const { tabId, origin, webContents } = activeTab.resolve();
    return { tabId, origin, url: urlOf(webContents) };
  } catch { return null; }
}

export function writeTargetOf(activeTab: ActiveTabResolver): { tabId: string; origin: string | null; title?: string } | null {
  try {
    const { tabId, origin, webContents } = activeTab.resolve();
    return { tabId, origin, title: webContents.getTitle?.() ?? "" };
  } catch { return null; }
}
