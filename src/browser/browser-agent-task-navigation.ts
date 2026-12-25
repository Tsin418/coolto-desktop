import type { BrowserPageHandoffView } from
  "../desktop/shared/types/browser.js";

export interface BrowserAgentTaskNavigationRequest {
  sequence: number;
  taskId: string;
}

export interface BrowserPageHandoffNavigationRequest {
  page: BrowserPageHandoffView;
  sequence: number;
}

export function nextBrowserAgentTaskNavigation(
  previous: BrowserAgentTaskNavigationRequest | undefined,
  taskId: unknown,
): BrowserAgentTaskNavigationRequest | null {
  if (typeof taskId !== "string" || taskId.length === 0 || taskId.length > 128 ||
      /[\u0000-\u001f\u007f]/u.test(taskId)) return null;
  return { sequence: (previous?.sequence ?? 0) + 1, taskId };
}

export function nextBrowserPageHandoffNavigation(
  previous: BrowserPageHandoffNavigationRequest | undefined,
  page: unknown,
): BrowserPageHandoffNavigationRequest | null {
  if (!page || typeof page !== "object") return null;
  const value = page as Partial<BrowserPageHandoffView>;
  if (typeof value.title !== "string" || typeof value.url !== "string" ||
      value.title.length === 0 || value.title.length > 160 || value.url.length > 2_048 ||
      !/^https?:\/\//u.test(value.url)) return null;
  const intent = INTENTS.find((known) => known === value.intent);
  const job = jobOf(value.job);
  const ticket = typeof value.ticket === "string" && /^[\w-]{1,100}$/u.test(value.ticket) ? value.ticket : undefined;
  const tabId = typeof value.tabId === "string" && /^[\w-]{1,128}$/u.test(value.tabId) ? value.tabId : undefined;
  const button = intent === "pressed" ? short(value.button) : "";
  const prefilled = Number.isSafeInteger(value.prefilled) && value.prefilled! > 0 ? value.prefilled : undefined;
  return {
    page: { title: value.title, url: value.url, ...(intent ? { intent } : {}), ...(button ? { button } : {}), ...(job ? { job } : {}),
      ...(tabId ? { tabId } : {}), ...(ticket ? { ticket } : {}), ...(prefilled ? { prefilled } : {}) },
    sequence: (previous?.sequence ?? 0) + 1,
  };
}

const INTENTS = ["analyze_jd", "fill_form", "press_next", "next_page", "pressed"] as const;

function jobOf(value: unknown): BrowserPageHandoffView["job"] {
  const { jdId, title, company, resumeTitle } = (value ?? {}) as Record<string, unknown>;
  if (typeof title !== "string" || !title || typeof company !== "string") return undefined;
  const { contact, code } = ((value as Record<string, unknown>).referral ?? {}) as Record<string, unknown>;
  const referral = { contact: short(contact), code: short(code) };
  return { ...(typeof jdId === "string" && /^[\w-]{1,200}$/u.test(jdId) ? { jdId } : {}),
    title: title.slice(0, 300), company: company.slice(0, 300),
    ...(typeof resumeTitle === "string" ? { resumeTitle: resumeTitle.slice(0, 300) } : {}),
    ...(referral.contact || referral.code ? { referral } : {}) };
}

const short = (value: unknown): string => typeof value === "string" ? value.slice(0, 240) : "";

/** Claims each handoff sequence once, after the chat target exists. */
export function claimBrowserPageHandoff(
  request: { sequence: number } | undefined,
  handledSequence: number,
  ready: boolean,
): number | null {
  if (!request || !ready || request.sequence <= handledSequence) return null;
  return request.sequence;
}
