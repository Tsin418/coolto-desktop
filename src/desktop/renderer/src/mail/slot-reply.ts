import type { NoticeChooseView, NoticeSlotOption } from "@desktop/types";
import type { ReplyRequest } from "../reply/open-reply";
import { refusedTimes } from "./refused-times";

/** What to answer about the times of a message: take one, keep the set one when asked to move, or propose others. */
export function slotReply(
  choose: NoticeChooseView, about: { applicationId: string; notice: string; test: boolean },
  option: NoticeSlotOption | undefined, keep: boolean,
): ReplyRequest {
  const time = keep ? choose.current : option?.at;
  const moving = choose.kind === "move" ? keep ? "keep" as const : "agree" as const : undefined;
  return {
    applicationId: about.applicationId, notice: about.notice, kind: time ? "confirm" : "times",
    proposed: {
      ...time ? { start: new Date(time).getTime(), ...moving ? { moving } : {} } : { refused: refusedTimes(choose) },
      minutes: option?.minutes ?? 60, type: about.test ? "assessment" : "other",
    },
  };
}
