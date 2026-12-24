/** Which recruiting system a careers address belongs to. Nothing is read here. */
export const BOARD_PROVIDERS = [
  "greenhouse", "lever", "ashby", "smartrecruiters", "workday", "workable", "recruitee", "personio", "teamtailor", "moka",
] as const;
export type BoardProvider = typeof BOARD_PROVIDERS[number];

/** `sourceKey` is all an adapter needs to find the company again. */
export interface BoardAddress { provider: BoardProvider; sourceKey: string }

export const MAX_SOURCE_KEY_CHARS = 200;

export function isBoardProvider(value: unknown): value is BoardProvider {
  return typeof value === "string" && (BOARD_PROVIDERS as readonly string[]).includes(value);
}

const NAME = /^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u;
const HOST = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/u;
const WORKDAY_HOST = /^([a-z0-9-]+)\.(wd\d+)\.myworkdayjobs(-impl)?\.com$/u;

/** Whether a stored or passed key can be put into an address of that system. */
export function isSourceKey(provider: BoardProvider, key: string): boolean {
  if (!key || key.length > MAX_SOURCE_KEY_CHARS) return false;
  if (provider === "teamtailor") return HOST.test(key);
  // The only system whose companies may have a space in their address.
  if (provider === "ashby") return NAME.test(key.replace(/ /gu, "-"));
  const parts = key.split("/");
  const count = provider === "workday" ? 3 : provider === "moka" ? 3 : 1;
  if (parts.length !== count || !parts.every((part) => NAME.test(part))) return false;
  return provider === "workday" ? /^wd\d+$/u.test(parts[1]!) : provider !== "moka" || ["social", "campus"].includes(parts[0]!);
}

export function boardAddress(value: string): BoardAddress | undefined {
  let url: URL;
  try { url = new URL(/^https?:\/\//iu.test(value.trim()) ? value.trim() : `https://${value.trim()}`); } catch { return undefined; }
  const path = url.pathname.split("/").filter(Boolean).map((part) => {
    try { return decodeURIComponent(part); } catch { return part; }
  });
  const found = systemOf(url.hostname.toLowerCase(), path, url.searchParams);
  return found && isSourceKey(found.provider, found.sourceKey) ? found : undefined;
}

function systemOf(host: string, path: string[], query: URLSearchParams): BoardAddress | undefined {
  const at = (provider: BoardProvider, key: string | null | undefined): BoardAddress | undefined =>
    key ? { provider, sourceKey: key } : undefined;
  if (/^(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io$/u.test(host)) {
    return at("greenhouse", (path[0] === "embed" ? query.get("for") : path[0])?.toLowerCase());
  }
  if (host === "boards-api.greenhouse.io" && path[1] === "boards") return at("greenhouse", path[2]?.toLowerCase());
  if (host === "jobs.lever.co") return at("lever", path[0]?.toLowerCase());
  if (host === "api.lever.co" && path[1] === "postings") return at("lever", path[2]?.toLowerCase());
  if (host === "jobs.ashbyhq.com") return at("ashby", path[0]);
  if (host === "api.ashbyhq.com" && path[1] === "job-board") return at("ashby", path[2]);
  if (/^(?:jobs|careers)\.smartrecruiters\.com$/u.test(host)) return at("smartrecruiters", path[0]);
  if (host === "api.smartrecruiters.com" && path[1] === "companies") return at("smartrecruiters", path[2]);
  const [, tenant, shard] = WORKDAY_HOST.exec(host) ?? [];
  if (tenant && shard) {
    const site = path[0] === "wday" ? path[3] : path.find((part) => !/^[a-z]{2}-[a-z]{2}$/iu.test(part));
    return site ? at("workday", `${tenant}/${shard}/${site}`) : undefined;
  }
  if (host === "apply.workable.com") return at("workable", (path[0] === "api" ? path[4] : path[0] === "j" ? undefined : path[0])?.toLowerCase());
  const company = /^([a-z0-9-]+)\.(workable\.com|recruitee\.com|jobs\.personio\.(?:de|com))$/u.exec(host);
  if (company && !["www", "jobs", "apply", "api"].includes(company[1]!)) {
    const system = company[2]!;
    return at(system === "workable.com" ? "workable" : system === "recruitee.com" ? "recruitee" : "personio", company[1]);
  }
  if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)?\.teamtailor\.com$/u.test(host) && !/^(?:www|app|api)\./u.test(host)) return at("teamtailor", host);
  if (host === "app.mokahr.com") {
    const mode = /^campus/u.test(path[0] ?? "") ? "campus" : /^(?:social|apply)/u.test(path[0] ?? "") ? "social" : undefined;
    return mode && path[1] && path[2] ? at("moka", `${mode}/${path[1]}/${path[2]}`) : undefined;
  }
  return undefined;
}

const LINK = /https?:(?:\\?\/){2}[^\s"'<>()]+/giu;

/** The system behind a company's own careers page: most of them link to it or embed it. */
export function boardInPage(html: string): BoardAddress | undefined {
  for (const [link] of html.matchAll(LINK)) {
    const found = boardAddress(link.replace(/\\\//gu, "/").replace(/&amp;/gu, "&"));
    // "embed" and "v1" are addresses of the system itself, not of a company.
    if (found && !/^(?:embed|v\d|api|assets|static|js)$/iu.test(found.sourceKey)) return found;
  }
  return undefined;
}
