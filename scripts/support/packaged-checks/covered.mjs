/**
 * Nothing lies on a button: the bars that stay at the foot, the apply panel and the dialogs are looked at
 * in a small and in a very low window. A notice once lay on the buttons of the panel there.
 */
import { setTimeout as sleep } from "node:timers/promises";

import { openPage } from "./common.mjs";

const SIZES = [[1024, 700], [640, 410]];
const AREAS = ".shell-notice,.apply-notices,.job-collected,.today-done,.tracker-action-bar,.job-search-dock,.apply-sheet,.dialog-card";
const HINT = "Boolean(document.querySelector('[data-testid=reminder-hint]')?.getClientRects().length)";

/** Runs in the page. What is folded away has a place on the page all the same, so it is asked whether it shows. */
const UNFOLD = `(() => {
  const folded = [...document.querySelectorAll('${AREAS}')].flatMap((area) => [...area.querySelectorAll('details:not([open])')]);
  for (const details of folded) details.open = true;
  return folded.length;
})()`;

/** Runs in the page. A control is scrolled to the middle first, clear of sticky feet; what then still lies on it covers it. */
const LOOK = `(() => {
  const name = (e) => e.dataset.testid || (e.className + '').split(' ')[0] || e.tagName.toLowerCase();
  const bad = [];
  if (document.documentElement.scrollWidth > innerWidth) bad.push('the page scrolls sideways');
  for (const area of document.querySelectorAll('${AREAS}')) {
    if (!area.getClientRects().length) continue;
    for (const button of area.querySelectorAll('button,input:not([type=file]),select,textarea,a[href]')) {
      if (!button.getClientRects().length || !button.checkVisibility() || button.disabled || button.closest('[inert]')) continue;
      // Behind an open panel or dialog nothing is meant to be pressed.
      const front = document.querySelector('.dialog-backdrop') ?? document.querySelector('.apply-sheet');
      if (front && !front.contains(button) && !area.matches('.shell-notice,.job-collected')) continue;
      button.scrollIntoView({ block: 'center', inline: 'nearest' });
      const box = button.getBoundingClientRect();
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      if (top && (button.contains(top) || top.closest('label')?.contains(button))) continue;
      const label = (button.innerText || button.getAttribute('aria-label') || button.type || '').trim().slice(0, 20);
      const over = top?.closest('${AREAS},header,footer') ?? top;
      bad.push('"' + label + '" of ' + name(area) + (over ? ' is under ' + name(over) : ' is outside the window'));
    }
  }
  return bad;
})()`;

export async function nothingCovers(run) {
  const { app } = run;
  const resize = async ([width, height]) => {
    await app.session.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 0, mobile: false });
    await sleep(350);
  };
  const found = [];
  let looks = 0;
  let unfolded = 0;
  const lookOnce = async (where) => {
    for (const size of SIZES) {
      await resize(size);
      looks += 1;
      for (const line of await app.js(LOOK)) found.push(`${where} at ${size.join("x")}: ${line}`);
    }
    await resize(SIZES[0]);
  };
  /** As it comes up, and once more with everything unfolded, as far as something is folded. */
  const look = async (where) => {
    await lookOnce(where);
    const count = await app.js(UNFOLD);
    unfolded += count;
    if (count) await lookOnce(`${where}, unfolded,`);
  };
  // The notice about reminders is up again, as for somebody who just saved a first interview.
  await app.reload("localStorage.removeItem('coolto.reminder-while-open-hint')");
  await openPage(run, "today");
  await app.until("the notice about reminders", HINT);
  await look("today");
  await app.click({ css: "[data-testid=today-view] .today-row button", text: "去投递" });
  await app.until("the apply panel", "Boolean(document.querySelector('[data-testid=apply-job-panel] button'))");
  await look("apply panel");
  await app.press("Escape");
  await app.until("the closed panel", "!document.querySelector('[data-testid=apply-sheet]')");
  await openPage(run, "tracker");
  await app.click(".tracker-select-button");
  await app.until("the bar of the ticked applications", "Boolean(document.querySelector('.tracker-action-bar'))");
  await look("ticked applications");
  await app.click(".tracker-select-button");
  await app.click(".tracker-view-header .secondary-button:has(.lucide-clipboard-paste)");
  await app.until("the dialog for a notice", "Boolean(document.querySelector('[data-testid=mail-update-text]'))");
  await look("notice dialog");
  await app.press("Escape");
  await app.until("the closed dialog", "!document.querySelector('.dialog-backdrop')");
  await app.session.send("Emulation.clearDeviceMetricsOverride");
  if (found.length) throw new Error(`Something lies on a button:\n${[...new Set(found)].join("\n")}`);
  return `${looks} looks, ${unfolded} folded parts opened`;
}
