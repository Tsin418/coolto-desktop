import type { FoundNoticeView, MailNoticeKind } from "../../../shared/types/mailboxes.js";
import { privateNoticeText } from "../../../../tracker/private-notice-text.js";
import type { SystemNotice } from "../../system-notices.js";

const TITLES: Record<MailNoticeKind, [string, string]> = {
  interview: ["可能是面试通知", "Possible interview invitation"],
  changed: ["可能是面试改期", "Possible interview change"],
  canceled: ["可能是面试取消", "Possible interview cancellation"],
  test: ["可能是笔试通知", "Possible test invitation"],
  offer: ["可能是 Offer", "Possible offer"],
  rejected: ["可能是没通过的通知", "Possible rejection"],
};
const MOST_NAMES = 3;

/** What the system shows after a look into the mailbox found something. */
export function mailboxNoticeText(
  found: readonly FoundNoticeView[], language: "zh-CN" | "en-US", hidden = false,
): SystemNotice {
  const english = language === "en-US";
  if (hidden) {
    const at = found.length === 1 ? found[0]!.at : null;
    const plain = privateNoticeText(at ?? undefined, language);
    return { title: plain.title, body: plain.body || (english ? "Open Coolto to see it" : "打开 Coolto 查看") };
  }
  const about = (item: FoundNoticeView): string => item.companyName || item.subject;
  const [only] = found;
  if (found.length === 1 && only) {
    const time = only.at ? new Date(only.at).toLocaleString(language, {
      month: "long", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: english,
    }) : "";
    const when = time && only.due ? (english ? `by ${time}` : `${time} 前`) : time;
    return { title: TITLES[only.kind][english ? 1 : 0], body: [about(only), when].filter(Boolean).join(" · ") };
  }
  const names = [...new Set(found.map(about))];
  return {
    title: english ? `${found.length} mails may be about your applications` : `邮箱里有 ${found.length} 封邮件可能是求职通知`,
    body: names.slice(0, MOST_NAMES).join(english ? ", " : "、") + (names.length > MOST_NAMES ? "…" : ""),
  };
}
