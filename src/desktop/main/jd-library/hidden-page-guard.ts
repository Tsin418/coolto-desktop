/** What a page opened in the background may ask for and may do. */
import { assertPublicHttpsUrl } from "../../../net/public-https-policy.js";

/** Leaves out allow-popups, allow-modals (alert, print, leave prompts), allow-forms and allow-downloads. */
const SANDBOX = "sandbox allow-scripts allow-same-origin";
const HELD_BY_THE_PAGE = /^(?:data|blob):|^about:blank$/u;

/** The first check of every request; the proxy checks the addresses behind the name. */
export function allowedInHiddenPage(url: string): boolean {
  if (HELD_BY_THE_PAGE.test(url)) return true;
  if (!/^(?:https|wss):/iu.test(url)) return false;
  try {
    assertPublicHttpsUrl(url.replace(/^wss:/iu, "https:"));
    return true;
  } catch {
    return false;
  }
}

/** A further policy only ever narrows what the page's own policy allows. */
export function sandboxedHeaders(headers: Record<string, string[]>): Record<string, string[]> {
  const name = Object.keys(headers).find((key) => key.toLowerCase() === "content-security-policy") ?? "content-security-policy";
  return { ...headers, [name]: [...headers[name] ?? [], SANDBOX] };
}
