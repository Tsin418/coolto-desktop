import type { WebContents } from "electron";

import { addressActs } from "../../../browser/acting-address.js";
import { normalizeBrowserNavigationUrl } from "../../../browser/browser-navigation-url.js";

/** Recruiting systems that other sites put into their own pages. */
const FORM_HOSTS = /(?:^|\.)(?:greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|workable\.com|smartrecruiters\.com|icims\.com|jobvite\.com|taleo\.net|successfactors\.(?:com|eu)|bamboohr\.com|teamtailor\.com|breezy\.hr|rippling\.com|mokahr\.com|zhiye\.com|beisen\.com|hotjob\.cn)$/iu;
const FORM_PATH = /apply|application|career|job|resume|recruit|candidate|zhaopin|wangshen|toudi/iu;
/** Free words in a query may say anything, such as the campaign of an advertisement. */
const FORM_QUERY = /[?&](?:gh_jid|(?:job|position|vacancy|requisition)_?id)=/iu;

/**
 * The address of a large frame of another site that looks like an application form. Nothing is read
 * from the frame itself: the browser keeps it apart, and only its address is used.
 */
export function applicationFrame(contents: WebContents, shown: readonly string[]): string | undefined {
  const main = contents.mainFrame;
  if (!main || main.isDestroyed()) return undefined;
  const live = main.frames.filter((frame) => !frame.isDestroyed());
  const seen = shown.map(addressOf).filter(Boolean);
  for (const frame of live) {
    const url = frame.origin === main.origin ? null : normalizeBrowserNavigationUrl(frame.url);
    if (!url) continue;
    // A frame that went on to another page of its site is known by being the only one of it.
    const alone = live.filter(({ origin }) => origin === frame.origin).length === 1;
    if (!seen.includes(addressOf(url)) && !(alone && seen.some((address) => originOf(address) === originOf(url)))) continue;
    const { hostname, pathname, search } = new URL(url);
    const isForm = FORM_HOSTS.test(hostname) || FORM_PATH.test(pathname) || FORM_QUERY.test(search);
    // Opening some addresses is already the application itself.
    if (isForm && !addressActs(url)) return url;
  }
  return undefined;
}

function addressOf(url: string): string {
  try { return new URL(url).href.split("#")[0]!; } catch { return ""; }
}

function originOf(url: string): string {
  try { return new URL(url).origin; } catch { return ""; }
}
