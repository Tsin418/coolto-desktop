import type { ClickTargetHint } from "./browser-click-guards.js";

/**
 * "Easy Apply" and "申请职位" that are plain links to the form of the same site. They are opened as
 * an address and never pressed: a button with the same words may send the resume at once.
 */
const ENTRY = new RegExp(`^(?:${[
  "(?:立即|马上|我要|在线|去|开始|点击)?(?:申请|应聘)(?:该|此|这个|本)?(?:职位|岗位|工作)?", "(?:去)?填写申请表?",
  "(?:easy |quick )?apply(?: (?:now|here|online|today|manually))?(?: (?:for|to) .{1,160})?",
  "(?:start|begin|continue) (?:your |my |an |the )?application",
].join("|")})$`, "iu");
/** An address with such a word may already do what the button says. */
const DOES_IT = /submit|confirm|deliver|toudi|one-?click|(?:^|[/_-])send(?:$|[/_-])|(?:^|[/_-])do_?(?:apply|post)|\/(?:api|ajax)\/|\.(?:do|action|json|ashx)(?:$|[?;])|[?&](?:resume|cv|attachment)[^=&]*=/iu;

/** `here`: the open page. A link that stays on it is a button in disguise, as its script does the work. */
export function applicationEntryUrl(hint: ClickTargetHint, origin: string | null | undefined, here: () => string = () => ""): string | null {
  if (hint.tagName.toLowerCase() !== "a" || !origin || hint.inForm || hint.download) return null;
  if ((hint.role ?? "").toLowerCase() === "button" || (hint.editedFields ?? 0) > 1) return null;
  const shown = [hint.ariaLabel, hint.text, hint.title].map(plain).filter(Boolean);
  if (!shown.length || !shown.every((text) => ENTRY.test(text))) return null;
  let url: URL;
  try { url = new URL(hint.href); } catch { return null; }
  if (!/^https?:$/u.test(url.protocol) || url.origin !== origin || url.username || url.password) return null;
  if (/^(?:#(?![!/]).*)?$/u.test(url.hash) && url.href.split("#")[0] === here().split("#")[0]) return null;
  return DOES_IT.test(`${url.pathname}${url.search}`) ? null : url.toString();
}

function plain(value: string | null | undefined): string {
  return (value ?? "").normalize("NFKC").replace(/\s+/gu, " ").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").trim();
}
