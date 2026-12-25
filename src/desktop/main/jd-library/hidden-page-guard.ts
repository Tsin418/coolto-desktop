/** What a page opened in the background may ask for and may do. */
import { assertPublicHttpsUrl } from "../../../net/public-https-policy.js";

/** Leaves out allow-popups, allow-modals (alert, print, leave prompts), allow-forms and allow-downloads. */
const SANDBOX = "sandbox allow-scripts allow-same-origin";
/**
 * What the system would ask the user about, or do, for the page. Not all of it asks for a permission
 * first: a page that asks for a passkey opens a dialog of Windows, which even kept the app from ending.
 */
const SWITCHED_OFF = [
  "publickey-credentials-get", "publickey-credentials-create", "otp-credentials", "identity-credentials-get", "digital-credentials-get",
  "bluetooth", "usb", "hid", "serial", "midi", "camera", "microphone", "display-capture", "geolocation", "payment", "web-share",
  "clipboard-read", "clipboard-write", "fullscreen", "idle-detection", "screen-wake-lock", "local-fonts", "window-management",
].map((feature) => `${feature}=()`).join(", ");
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

/** Where the page as a whole may go: only to what comes with headers, as these hold it down. */
export function mayMoveTo(url: string): boolean {
  return /^https:/iu.test(url) && allowedInHiddenPage(url);
}

/** A service worker could answer for its site from then on, without the headers added here. */
export function asksForServiceWorker(headers: Record<string, string>): boolean {
  return Object.keys(headers).some((name) => name.toLowerCase() === "service-worker");
}

/** A further content policy only ever narrows the page's own; of the features none is left on. */
export function sandboxedHeaders(headers: Record<string, string[]>): Record<string, string[]> {
  const kept = Object.fromEntries(Object.entries(headers).filter(([key]) => !/^(?:permissions|feature)-policy$/iu.test(key)));
  const name = Object.keys(kept).find((key) => key.toLowerCase() === "content-security-policy") ?? "content-security-policy";
  return { ...kept, [name]: [...kept[name] ?? [], SANDBOX], "permissions-policy": [SWITCHED_OFF] };
}
