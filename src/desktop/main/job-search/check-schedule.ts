/** Late enough to stay out of the way of the start. */
const FIRST_CHECK_MS = 25_000;
const LOOK_AGAIN_MS = 30 * 60_000;

/** Calls `check` soon after the start and then regularly, until the window closes. */
export function scheduleChecks(
  window: { once(event: "closed", listener: () => void): unknown }, check: () => void, every = LOOK_AGAIN_MS,
): void {
  const first = setTimeout(check, FIRST_CHECK_MS);
  const regular = setInterval(check, every);
  // A check that is still to come never keeps the program running.
  first.unref();
  regular.unref();
  window.once("closed", () => { clearTimeout(first); clearInterval(regular); });
}
