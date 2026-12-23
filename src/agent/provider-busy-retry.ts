import { setTimeout as sleep } from "node:timers/promises";

import type { SimpleStreamOptions } from "@earendil-works/pi-ai";

import { isSpentQuota } from "./provider-refusal-reason.js";

type FetchFunction = NonNullable<SimpleStreamOptions["fetch"]>;

/** Too many requests, or no capacity at this moment. Nothing of the answer exists yet. */
const BUSY = new Set([429, 502, 503, 529]);
export const BUSY_RETRIES = 3;
/** All waits of one request together. Longer than this the user should know instead of waiting. */
const LONGEST_WAIT_MS = 60_000;
const FIRST_WAIT_MS = 500;

/**
 * Free and small accounts allow a few requests a minute, and one task needs many: without
 * waiting, the first refusal ended it. pi-ai's `maxRetries` cannot be used here: it also
 * repeats refused connections and spent quotas, which the user has to hear about at once.
 */
export function patientFetch(base: FetchFunction, retries = BUSY_RETRIES): FetchFunction {
  return async (input, init) => {
    let waited = 0;
    for (let attempt = 0; ; attempt += 1) {
      const response = await base(input, init);
      if (!BUSY.has(response.status) || attempt >= retries) return response;
      const said = await response.clone().text().catch(() => "");
      const wait = askedWait(response.headers, said) ?? FIRST_WAIT_MS * 2 ** attempt;
      waited += wait;
      if (isSpentQuota(said) || waited > LONGEST_WAIT_MS) return response;
      await sleep(wait, undefined, init?.signal ? { signal: init.signal } : {});
    }
  };
}

/** From `Retry-After`, or from "try again in 1.2s", "after 1 seconds", "retry in 41.2s". */
function askedWait(headers: Headers, said: string): number | undefined {
  const header = headers.get("retry-after");
  if (header) {
    const seconds = Number(header);
    const wait = Number.isNaN(seconds) ? Date.parse(header) - Date.now() : seconds * 1_000;
    if (Number.isFinite(wait)) return Math.max(0, wait);
  }
  const [, minutes, amount, unit] =
    /(?:try again|retry) (?:in|after) (?:(\d+)m)?([\d.]+) ?(ms|s)/iu.exec(said) ?? [];
  if (!amount) return undefined;
  return Number(minutes ?? 0) * 60_000 + Number(amount) * (unit?.toLowerCase() === "ms" ? 1 : 1_000);
}
