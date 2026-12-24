const ANY_ID = /id$|^(?:no|code|jk)$|job|post|position|vacanc|req/iu;
/** A step, a draft or a visit has a number too. */
const NOT_THE_JOB = /step|stage|page|form|section|draft|session|trac|visit|user|utm|ref|source|channel|token|lang/iu;

/** Every parameter by which an address may name a posting, also a plain `?id=5`. */
export function postingParams(url: string): Map<string, string> {
  try {
    const { searchParams, hash } = new URL(url);
    return new Map([...searchParams, ...new URLSearchParams(hash.split("?")[1] ?? "")]
      .filter(([key, value]) => value && ANY_ID.test(key) && !NOT_THE_JOB.test(key))
      .map(([key, value]) => [key.toLowerCase(), value]));
  } catch { return new Map(); }
}
