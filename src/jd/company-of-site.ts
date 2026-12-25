/**
 * The company that jobs saved before give to a new one of the same recruiting site. Only addresses
 * that belong to one employer count; on a job board, a university site or the like many employers
 * share the address, and nothing is carried over there.
 */
const PATH_OF_ONE: ReadonlyArray<readonly [host: RegExp, path: RegExp]> = [
  [/(?:^|\.)mokahr\.com$/u, /^\/(?:m\/)?(?:social-recruitment|campus-recruitment|recommendation-recruitment|recommendation-apply|campus_apply|apply)\/([^/]+)/u],
  [/^(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io$/u, /^\/(?!embed\b)([^/]+)/u],
  [/^jobs(?:\.eu)?\.lever\.co$/u, /^\/([^/]+)/u],
  [/^jobs\.ashbyhq\.com$/u, /^\/([^/]+)/u],
  [/^apply\.workable\.com$/u, /^\/(?!(?:j|api)\/)([^/]+)/u],
  [/^(?:jobs|careers)\.smartrecruiters\.com$/u, /^\/([^/]+)/u],
];
/** A name of its own in front of the recruiting system, or a company's own careers site. */
const HOST_OF_ONE: readonly RegExp[] = [
  /^(?!www\.)[a-z0-9-]+\.jobs\.(?:feishu\.cn|f\.mioffice\.cn|larksuite\.com)$/u,
  /^(?!www\.)[a-z0-9-]+\.(?:zhiye\.com|recruitee\.com|teamtailor\.com|breezy\.hr|bamboohr\.com)$/u,
  /^[a-z0-9-]+\.jobs\.personio\.(?:de|com)$/u,
  /^[a-z0-9-]+\.wd\d+\.myworkdayjobs\.com$/u,
  /^(?:jobs\.bytedance\.com|careers\.tencent\.com|join\.qq\.com|job\.xiaohongshu\.com|zhaopin\.meituan\.com)$/u,
];

export function employerSiteOf(address: string | null | undefined): string | null {
  let url: URL;
  try { url = new URL(address ?? ""); } catch { return null; }
  const host = url.hostname.toLowerCase();
  const byPath = PATH_OF_ONE.find(([of]) => of.test(host));
  if (byPath) {
    const name = byPath[1].exec(url.pathname)?.[1];
    // Moka's old and new addresses name the same companies, so the host is left out.
    return name ? `${byPath[0].source}/${name.toLowerCase()}` : null;
  }
  return HOST_OF_ONE.some((of) => of.test(host)) ? host : null;
}

/** Nothing when the saved jobs of that site do not all name one company. */
export function companyOfSite(address: string, saved: ReadonlyArray<{ sourceUrl: string | null; company: string | null }>): string | null {
  const site = employerSiteOf(address);
  if (!site) return null;
  const names = saved.filter(({ sourceUrl }) => employerSiteOf(sourceUrl) === site)
    .map(({ company }) => company?.trim() ?? "").filter(Boolean);
  const alike = (name: string) => name.normalize("NFKC").toLowerCase().replace(/\s+/gu, "");
  return new Set(names.map(alike)).size === 1 ? names[0]! : null;
}
