export const JD_SOURCE_KINDS = [
  "manual",
  "pasted",
  "browser",
  "imported",
  "search",
  "sheet",
] as const;

export type JdSourceKind = typeof JD_SOURCE_KINDS[number];

export function normalizeJdSourceUrl(
  value: string | null | undefined,
): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  if (trimmed.length > 4096) throw new Error("岗位链接不能超过 4096 个字符");
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error("岗位链接必须是完整的网址");
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error("岗位链接只能以 http:// 或 https:// 开头");
  }
  if (url.username || url.password) {
    throw new Error("岗位链接不能包含用户名或密码");
  }
  return withoutTracking(url).toString();
}

/** For the addresses a page gives: one that is of no use must not cost the others. */
export function usableJdSourceUrl(value: string): string | null {
  try { return normalizeJdSourceUrl(value); } catch { return null; }
}

/** Parameters that only tell a site where a visitor came from. The page is the same without them. */
const TRACKING = /^(?:utm_.+|gclid|gclsrc|dclid|gbraid|wbraid|fbclid|msclkid|yclid|ttclid|twclid|igshid|bd_vid|qhclickid|_hs(?:enc|mi)|hsa_.+|mc_[ce]id|mkt_tok|_ga|_gl|spm|scm|gh_src|lever-(?:source|origin).*|trk|trkinfo|trackingid|refid|share_(?:source|medium|from))$/iu;

export function withoutTracking(url: URL): URL {
  const kept = [...url.searchParams].filter(([key]) => !TRACKING.test(key));
  // Untouched when there is nothing to remove, so that an unusual spelling stays as it was.
  if (kept.length === [...url.searchParams].length) return url;
  const clean = new URL(url);
  clean.search = new URLSearchParams(kept).toString();
  return clean;
}
