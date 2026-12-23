/**
 * Application pages often build a section only when it is scrolled into view. Walks once through a
 * page the user has not walked through yet, so its fields exist, and returns to the same place.
 */
export function buildLazySectionsScript(): string {
  return `(async () => {
  const pause = (ms) => new Promise((done) => setTimeout(done, ms));
  const page = document.scrollingElement || document.documentElement;
  if (!page) return false;
  const pageKey = () => location.href + '|' + Array.from(document.querySelectorAll('h1,h2,h3'))
    .map((el) => el.textContent).join('|').slice(0, 2000);
  if (window.__coolto_agent_walked === pageKey()) return false;
  const long = (el) => el.scrollHeight > el.clientHeight * 1.2 && el.clientHeight > 200;
  const scroller = long(page) ? page : Array.from(document.querySelectorAll('main,section,div'))
    .find((el) => long(el) && /auto|scroll/.test(getComputedStyle(el).overflowY));
  if (scroller) {
    const start = scroller.scrollTop;
    const smooth = scroller.style.scrollBehavior;
    scroller.style.scrollBehavior = 'auto';
    for (let step = 0; step < 30; step += 1) {
      const before = scroller.scrollTop;
      scroller.scrollTop = before + scroller.clientHeight * 0.8;
      await pause(70);
      if (scroller.scrollTop === before) {
        // The end: give a section that is still loading one more moment.
        const height = scroller.scrollHeight;
        await pause(250);
        if (scroller.scrollHeight === height) break;
      }
    }
    scroller.scrollTop = start;
    scroller.style.scrollBehavior = smooth;
  }
  window.__coolto_agent_walked = pageKey();
  return true;
})();`;
}
