/** What a service said when it refused, wherever it put it. */
export interface ProviderRefusal {
  /** The sentence for people, or "". */
  message: string;
  /** Everything it said, for recognising the cause. */
  raw: string;
  /** The HTTP status it means, when the answer itself came with 200. */
  status?: number;
}
type Fields = Record<string, unknown>;

const MAX_RAW = 4_000;
/** MiniMax reports errors as numbers of its own in an answer with status 200. */
const BASE_RESP_STATUS: Record<number, number> = {
  1000: 500, 1001: 500, 1002: 429, 1004: 401, 1008: 402, 1013: 500, 1024: 500, 1026: 400,
  1027: 400, 1033: 500, 1039: 429, 1041: 429, 1045: 429, 2013: 400, 2022: 404, 2045: 429, 2046: 429, 2047: 429,
  2049: 401, 2053: 402, 2056: 429, 2057: 401, 2061: 403, 2062: 429, 2064: 503, 2066: 500, 2067: 402, 2068: 403,
  2069: 404,
};

/** The error in an answer that came with status 200: `{error}`, `{object: "error"}` or `{base_resp}`. */
export function refusalIn(payload: unknown, announced = false): ProviderRefusal | undefined {
  const item = (Array.isArray(payload) ? payload[0] : payload) as Fields | null | undefined;
  if (!item || typeof item !== "object") return undefined;
  const base = item.base_resp as { status_code?: unknown; status_msg?: unknown } | undefined;
  const code = Number(base?.status_code ?? 0);
  if (code !== 0) {
    return { message: String(base?.status_msg ?? ""), raw: rawOf(item), status: BASE_RESP_STATUS[code] ?? 400 };
  }
  const failed = item.error || item.object === "error" || announced ||
    (item.choices === undefined && item.code !== undefined && typeof (item.message ?? item.msg) === "string");
  if (!failed) return undefined;
  const status = statusOf(item);
  return { message: messageIn(item), raw: rawOf(item), ...(status ? { status } : {}) };
}

/** The same for the body of a refused request, which can also be plain text or a web page. */
export function refusalFrom(body: string): ProviderRefusal {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    const page = /^\s*</u.test(body);
    return { message: page ? "" : body.trim(), raw: page ? "" : body.slice(0, MAX_RAW) };
  }
  const item: unknown = Array.isArray(parsed) ? parsed[0] : parsed;
  return { message: typeof item === "string" ? item : messageIn((item ?? {}) as Fields), raw: body.slice(0, MAX_RAW) };
}

function messageIn(item: Fields): string {
  const error = item.error ?? item;
  if (typeof error === "string") return error;
  const { message, msg, detail } = error as Fields;
  const said = message ?? msg ?? detail;
  return typeof said === "string" ? said : "";
}

function statusOf(item: Fields): number | undefined {
  const error = (typeof item.error === "object" && item.error ? item.error : item) as Fields;
  const status = [error.code, error.status, error.http_code, error.status_code, item.code, item.status].map(Number)
    .find((value) => value >= 400 && value < 600);
  return status;
}

function rawOf(item: Fields): string {
  return JSON.stringify(item).slice(0, MAX_RAW);
}
