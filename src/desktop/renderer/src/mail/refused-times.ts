import type { NoticeChooseView } from "@desktop/types";
import type { ReplyTime } from "../../../../reply/reply-types.js";

const USUAL_MINUTES = 60;

/** Every time the message names, when none of them fits: a reply must not propose them back. */
export function refusedTimes({ options, spans, off, days = [] }: NoticeChooseView): ReplyTime[] {
  const at = (wall: string): number => new Date(wall).getTime();
  return [
    ...options.map((item) => ({ start: at(item.at), end: at(item.at) + (item.minutes ?? USUAL_MINUTES) * 60_000 })),
    ...days.map((item) => ({ start: at(`${item}T00:00`), end: at(`${item}T23:59`) })),
    ...spans.map((item) => ({ start: at(item.from), end: at(item.to) })),
    ...off.map((item) => ({ start: at(item), end: at(item) + USUAL_MINUTES * 60_000 })),
  ];
}
