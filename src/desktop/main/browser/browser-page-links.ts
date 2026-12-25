import type { WebContents } from "electron";

import type { PageLink } from "../../../jd/page/open-page.js";
import { executeInSameOriginFrames, type FrameExecutionOptions } from "./browser-frame-execution.js";

const MAX_LINKS = 600;

/** The links the user sees on the open page, each with the card it stands on. Changes nothing. */
export async function readPageLinks(contents: WebContents, how: Pick<FrameExecutionOptions, "isolated"> = {}): Promise<PageLink[]> {
  const frames = await executeInSameOriginFrames<unknown>(contents, LINKS_SCRIPT, { ...how, userGesture: false });
  return frames.flatMap(({ value }) => Array.isArray(value) ? value : []).slice(0, MAX_LINKS).flatMap((raw: unknown) => {
    const link = raw as Partial<Record<keyof PageLink, unknown>> | null;
    if (!link || typeof link.href !== "string" || typeof link.text !== "string") return [];
    const text = (value: unknown, limit: number) => typeof value === "string" ? value.slice(0, limit) : "";
    return [{ href: link.href.slice(0, 4_096), text: text(link.text, 200), card: text(link.card, 400), company: text(link.company, 100) }];
  });
}

/**
 * A card is the largest part of the page that holds one job link and little else. Where the card
 * names its employer, the page marks it as such: a link to the company, or an element of that name.
 */
const LINKS_SCRIPT = `(() => {
  const clean = (value) => (value || '').split('\\n').map((line) => line.replace(/\\s+/g, ' ').trim()).filter(Boolean);
  const shape = (href) => href.split(/[?#]/)[0].replace(/[^/]*\\d[^/]*/g, '#').replace(/\\/[^/]{12,}$/, '/#');
  const seen = (el) => { const box = el.getBoundingClientRect(); return box.width > 0 && box.height > 0; };
  const links = [];
  for (const a of document.querySelectorAll('a[href]')) {
    if (links.length >= ${MAX_LINKS}) break;
    if (!/^https?:/.test(a.href) || !seen(a)) continue;
    const head = a.querySelector('h1,h2,h3,h4,h5,h6,[class*="title" i],[class*="job-name" i],[class*="jobname" i]');
    const text = clean((head && head.innerText) || a.innerText)[0] || clean(a.getAttribute('aria-label') || a.title)[0];
    if (!text) continue;
    let card = a;
    for (let step = 0; step < 7 && card.parentElement && card.parentElement !== document.body; step += 1) {
      const next = card.parentElement;
      if ((next.textContent || '').length > 600) break;
      const others = Array.from(next.querySelectorAll('a[href]')).some((b) => b.href !== a.href && shape(b.href) === shape(a.href));
      if (others) break;
      card = next;
    }
    const named = card.querySelector('a[href*="/gongsi/"],a[href*="/company/"],a[href*="/companies/"],a[href*="/employer"],a[href*="company_detail"],'
      + '[class*="company-name" i],[class*="companyname" i],[class*="company__name" i],[class*="company_name" i],[class*="brand-name" i],[class*="boss-name" i],[class*="employer-name" i]');
    links.push({ href: a.href, text: text.slice(0, 200), card: clean(card.innerText).join('\\n').slice(0, 400),
      company: named && named !== a ? (clean(named.innerText)[0] || '').slice(0, 100) : '' });
  }
  return links;
})();`;
