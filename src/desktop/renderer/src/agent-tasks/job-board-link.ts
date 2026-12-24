export interface JobBoardSource { provider: "greenhouse" | "lever"; sourceKey: string }

/**
 * The address of a careers page says which service it is and which company. Undefined means a
 * site that is not supported, or a bare name that could be either.
 */
export function jobBoardSource(value: string): JobBoardSource | undefined {
  const text = value.trim();
  let url: URL;
  try { url = new URL(/^https?:\/\//iu.test(text) ? text : `https://${text}`); } catch { return undefined; }
  const host = url.hostname.toLowerCase();
  const path = url.pathname.split("/").filter(Boolean);
  const found = /^(?:boards|job-boards)\.greenhouse\.io$/u.test(host)
    ? { provider: "greenhouse" as const, key: path[0] === "embed" ? url.searchParams.get("for") : path[0] }
    : host === "boards-api.greenhouse.io" && path[1] === "boards"
      ? { provider: "greenhouse" as const, key: path[2] }
      : host === "jobs.lever.co" ? { provider: "lever" as const, key: path[0] } : undefined;
  if (!found?.key || !/^[a-z0-9][a-z0-9_-]*$/iu.test(found.key)) return undefined;
  return { provider: found.provider, sourceKey: found.key.toLowerCase() };
}
