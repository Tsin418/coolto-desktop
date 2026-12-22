/** Reads what a page shows and reports. Pure, so test/packaged-checks.test.ts can cover it. */

/** What a CDP event says went wrong in the page, if anything. */
export function pageProblem({ method, params }) {
  if (method === "Runtime.exceptionThrown") {
    const { exception, text } = params.exceptionDetails;
    return `exception: ${(exception?.description ?? text).slice(0, 600)}`;
  }
  if (method === "Runtime.consoleAPICalled" && ["error", "assert"].includes(params.type)) {
    return `console.${params.type}: ${params.args.map((item) => item.value ?? item.description ?? "").join(" ").slice(0, 600)}`;
  }
  if (method === "Log.entryAdded" && params.entry.level === "error") {
    return `${params.entry.source}: ${params.entry.text.slice(0, 400)} ${params.entry.url ?? ""}`.trim();
  }
  return undefined;
}

/** Runs of Chinese characters in `shown` that the user did not write: `own` holds all their texts. */
export function foreignChinese(shown, own) {
  const runs = shown.match(/\p{Script=Han}+/gu) ?? [];
  return [...new Set(runs)].filter((run) => !own.includes(run));
}

/** Two counts of the same kinds of data, and the kinds where they differ. */
export function countDifferences(before, after) {
  return Object.keys({ ...before, ...after })
    .filter((kind) => before[kind] !== after[kind])
    .map((kind) => `${kind}: ${before[kind] ?? 0} -> ${after[kind] ?? 0}`);
}

/** The next full minute that leaves time to save: date fields know no seconds. */
export function nextMinute(now) {
  return new Date(Math.ceil((now.getTime() + 30_000) / 60_000) * 60_000);
}

/** A time as a date field takes it, in this computer's time zone. */
export function localMinute(date) {
  const two = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`;
}
