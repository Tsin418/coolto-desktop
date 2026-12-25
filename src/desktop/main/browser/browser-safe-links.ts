import { addressActs } from "../../../browser/acting-address.js";
import type { ClickTargetHint } from "./browser-click-target.js";
import { shownBy } from "./browser-click-words.js";
import { goOnWord } from "./browser-go-on-words.js";
import { readsAsCommand } from "./browser-safe-names.js";
import { bareWords, safeWordsOf } from "./browser-safe-words.js";

const PART = "(?:submit|apply|toudi|tijiao|deliver|withdraw|revoke|delete|remove|cancel|confirm|accept|agree|authori[sz]e|reject|decline|refresh|publish|send|greet|start-?chat|pay|checkout|purchase|sign|logout|log-?out|sign-?out|unsubscribe|activate|enable|collect|favou?rite|subscribe|sync|bind|claim|redeem)";
/** An address that is a verb does something when it is opened: "/resume/refresh", "/offer/accept". */
const ACTING_PATH = new RegExp(`/(?:do-?|one-?click-?)?${PART}(?:-(?:now|resume|job|offer|all|me|it|application|interview))?(?:\\.\\w+)?/?$`, "u");
const ACTING_QUERY = new RegExp(`[?&](?:action|act|do|op|method|cmd|operation|event)=(?:[^&]*-)?${PART}|[?&](?:confirm|accept|agree|submit|apply)=(?:1|true|yes|y)(?:&|$)`, "u");
/** Names of pages that read like a command. */
const PAGE_NAMES = /^(?:加入|联系|关于|认识|走[进近])我们$|^(?:join|contact|about|meet) (?:us|our team|the team)$/iu;

/** Whether opening this address may do something. Wider than `addressActs`: here a doubt is the user's to decide. */
function mayAct(address: string): boolean {
  const url = new URL(address);
  const spelled = (text: string) => text.replace(/([a-z0-9])([A-Z])/gu, "$1-$2").replaceAll("_", "-").toLowerCase();
  return addressActs(url) || ACTING_PATH.test(spelled(url.pathname)) || ACTING_QUERY.test(spelled(url.search));
}

/** The link that is pressed: the element itself or the one around it. */
function linkOf(hint: ClickTargetHint): ClickTargetHint | undefined {
  return [hint, ...hint.reaches ?? []].find((each) =>
    each.tagName.toLowerCase() === "a" && each.leaves === true && (each.role ?? "").toLowerCase() !== "button");
}

/** For a real link: where it leads, or why it is not opened. Undefined for everything else. */
export function linkSays(hint: ClickTargetHint): { to: string; why?: undefined } | { why: string } | undefined {
  const link = linkOf(hint);
  if (!link) return undefined;
  const shown = shownBy(hint);
  if (!shown.some((text) => /[\p{L}\p{N}]/u.test(text))) return { why: "这个链接没有可读的文字" };
  if (link.download) return { why: `「${shown[0]!.slice(0, 40)}」会下载文件` };
  if (mayAct(link.href)) return { why: `「${shown[0]!.slice(0, 40)}」的地址像是一点就生效，不是普通网页` };
  const command = shown.find((text) => readsAsCommand(text) && !safeWordsOf(text).length && !PAGE_NAMES.test(bareWords(text)) && !goOnWord(hint));
  return command ? { why: `认不出「${command.slice(0, 40)}」点了会做什么` } : { to: link.href };
}
