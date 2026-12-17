import { session, type Session } from "electron";

import { BROWSER_PARTITION } from "../browser/browser-session.js";
import { runAllClearSteps } from "./clear-all-steps.js";

/** The partition the in-app browser uses before an account scope is set. */
export function anonymousBrowserSession(): Session {
  return session.fromPartition(BROWSER_PARTITION);
}

/**
 * clearStorageData() leaves the HTTP disk cache (Partitions/browser-<scope>/Cache) and the
 * HTTP auth cache in place, so pages read in the in-app browser would survive a clear.
 */
export function clearBrowserSessions(targets: readonly Session[]): Promise<void> {
  return runAllClearSteps([...new Set(targets)].flatMap((target) => [
    () => target.clearStorageData(),
    () => target.clearCache(),
    () => target.clearAuthCache(),
  ]), "内置浏览器数据仍有部分未清除");
}
