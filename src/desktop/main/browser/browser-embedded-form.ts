import type { WebContents } from "electron";

import { normalizeBrowserNavigationUrl } from "../../../browser/browser-navigation-url.js";

/** Recruiting systems that other sites put into their own pages. */
const FORM_HOSTS = /(?:^|\.)(?:greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|workable\.com|smartrecruiters\.com|icims\.com|jobvite\.com|taleo\.net|successfactors\.(?:com|eu)|bamboohr\.com|teamtailor\.com|breezy\.hr|rippling\.com|mokahr\.com|zhiye\.com|beisen\.com|hotjob\.cn)$/iu;
const FORM_PATH = /apply|application|career|job|resume|recruit|candidate|zhaopin|wangshen|toudi/iu;

/**
 * The address of a large frame of another site that looks like an application form. Nothing is read
 * from the frame itself: the browser keeps it apart, and only its address is used.
 */
export function applicationFrame(contents: WebContents, shown: readonly string[]): string | undefined {
  const main = contents.mainFrame;
  if (!main || main.isDestroyed()) return undefined;
  const origins = new Set(shown.map(originOf).filter(Boolean));
  for (const frame of main.frames) {
    if (frame.isDestroyed() || frame.origin === main.origin) continue;
    const url = normalizeBrowserNavigationUrl(frame.url);
    if (!url || !origins.has(originOf(url))) continue;
    const { hostname, pathname, search } = new URL(url);
    if (FORM_HOSTS.test(hostname) || FORM_PATH.test(`${pathname}${search}`)) return url;
  }
  return undefined;
}

function originOf(url: string): string {
  try { return new URL(url).origin; } catch { return ""; }
}
