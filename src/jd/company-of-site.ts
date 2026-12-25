/**
 * The company that jobs saved before give to a new one of the same recruiting site. Only addresses
 * that belong to one employer count; on a job board, a university site or the like many employers
 * share the address, and nothing is carried over there. A wrong name is worse than none.
 */
import { namesCompany } from "./duplicates.js";
import { legalCompanyName, writesForSomebody } from "./posting-employer.js";

const PATH_OF_ONE: ReadonlyArray<readonly [host: RegExp, path: RegExp]> = [
  [/(?:^|\.)mokahr\.com$/u, /^\/(?:m\/)?(?:social-recruitment|campus-recruitment|recommendation-recruitment|recommendation-apply|campus_apply|apply)\/([^/]+)/u],
  [/^(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io$/u, /^\/([^/]+)/u],
  [/^jobs(?:\.eu)?\.lever\.co$/u, /^\/([^/]+)/u],
  [/^jobs\.ashbyhq\.com$/u, /^\/([^/]+)/u],
  [/^apply\.workable\.com$/u, /^\/([^/]+)/u],
  [/^(?:jobs|careers)\.smartrecruiters\.com$/u, /^\/([^/]+)/u],
];
/** Parts of the recruiting system's own address, which stand where others have the name of an employer. */
const NOBODY_OF_PATH = /^(?:_.*|embed|j|ni|api|oneclick-ui|external-referrals|jobs?|companies|company|search|static|assets|apply|careers?|users?|sr-jobs|[a-z]{2}(?:-[a-z]{2})?)$/u;
const NOBODY_OF_HOST = /^(?:www\d*|apps?|m|h5|mobile|web|portal|api|open|auth|login|passport|sso|accounts?|my|admin|static|assets|cdn|img|files?|docs?|help|support|blog|about|demo|test|beta|jobs?|careers?|hr|hire|hiring|recruit(?:ing|ment)?|talent|campus|social|intern|apply|zhaopin|zhiye|xiaozhao|resources?|partners?|developers?)$/u;
/** A name of its own in front of the recruiting system. */
const HOST_OF_ONE: readonly RegExp[] = [
  /^([a-z0-9-]+)\.jobs\.(?:feishu\.cn|f\.mioffice\.cn|larksuite\.com)$/u,
  /^([a-z0-9-]+)\.(?:zhiye\.com|recruitee\.com|teamtailor\.com|breezy\.hr|bamboohr\.com)$/u,
  /^([a-z0-9-]+)\.jobs\.personio\.(?:de|com)$/u,
  /^([a-z0-9-]+)\.wd\d+\.myworkdayjobs\.com$/u,
];
/** A company's own careers site. */
const OWN_SITE = /^(?:jobs\.bytedance\.com|careers\.tencent\.com|join\.qq\.com|job\.xiaohongshu\.com|zhaopin\.meituan\.com)$/u;

export function employerSiteOf(address: string | null | undefined): string | null {
  let url: URL;
  try { url = new URL(address ?? ""); } catch { return null; }
  const host = url.hostname.toLowerCase();
  const byPath = PATH_OF_ONE.find(([of]) => of.test(host));
  if (byPath) {
    const name = byPath[1].exec(url.pathname)?.[1]?.toLowerCase();
    // Moka's old and new addresses name the same companies, so the host is left out.
    return name && !NOBODY_OF_PATH.test(name) ? `${byPath[0].source}/${name}` : null;
  }
  if (OWN_SITE.test(host)) return host;
  const named = HOST_OF_ONE.map((of) => of.exec(host)?.[1]).find(Boolean);
  return named && !NOBODY_OF_HOST.test(named) ? host : null;
}

/**
 * Nothing when the saved jobs of that site do not all name one company, nor when the posting itself
 * (`text`) speaks for somebody else: an agency hires for many, a group for each of its companies.
 */
export function companyOfSite(address: string, saved: ReadonlyArray<{ sourceUrl: string | null; company: string | null }>, text = ""): string | null {
  const site = employerSiteOf(address);
  if (!site) return null;
  const names = saved.filter(({ sourceUrl }) => employerSiteOf(sourceUrl) === site)
    .map(({ company }) => company?.trim() ?? "").filter(Boolean);
  const alike = (name: string) => name.normalize("NFKC").toLowerCase().replace(/\s+/gu, "");
  if (new Set(names.map(alike)).size !== 1) return null;
  const lines = text.split("\n");
  if (writesForSomebody(lines)) return null;
  const registered = lines.flatMap(legalCompanyName);
  return !registered.length || registered.some((name) => namesCompany(name, names[0]!)) ? names[0]! : null;
}
