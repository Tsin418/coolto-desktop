import type { MailInterviewInput } from "./mail-update-types.js";
import { noticeDuration } from "./notice-duration.js";
import {
  noticeInterviewType, noticeKind, noticeRounds, noticeSentences, noticeSubject, type NoticeKind, type NoticeSentence,
} from "./notice-kind.js";
import { isStreetAddress, noticeInterviewer, noticePlace } from "./notice-place.js";

const LONGEST_QUOTE = 300;

export interface PartialNotice {
  kind: NoticeKind | null;
  /** What it is about, also when it tells no news of it. */
  subject: "interview" | "test" | null;
  evidence: string;
  interview: Pick<MailInterviewInput, "interviewType" | "roundNumber" | "durationMinutes" | "locationOrLink" | "interviewer">;
}

/** What the card of an interview says beside its time. */
export function partialNotice(kind: NoticeKind | null, sentences: readonly NoticeSentence[], body: string): PartialNotice {
  const rounds = noticeRounds(sentences);
  const place = noticePlace(body);
  const interviewer = noticeInterviewer(body);
  const duration = noticeDuration(body);
  const type = noticeInterviewType(sentences);
  return {
    kind, subject: noticeSubject(sentences), evidence: evidence(sentences.map((item) => item.text), kind ?? "invited"),
    interview: {
      // "地点：…路88号" says on site although no word of it does.
      interviewType: type === "other" && place && isStreetAddress(place) ? "onsite" : type,
      ...rounds.length === 1 ? { roundNumber: rounds[0]! } : {}, ...duration ? { durationMinutes: duration } : {},
      ...place ? { locationOrLink: place } : {}, ...interviewer ? { interviewer } : {},
    },
  };
}

/** The shortest words that tell the news, to read on the card. */
export function evidence(sentences: readonly string[], kind: NoticeKind): string {
  const tells = (item: string): boolean => noticeKind(noticeSentences(item), kind === "invited" || kind === "changed") === kind;
  const single = sentences.flatMap((item) => item.split(/，|(?<=\p{Script=Han}),/u)).map((item) => item.trim()).find(tells) ?? sentences.find(tells)
    ?? sentences.find((item) => /面试|笔试|测评|interview|assessment/iu.test(item)) ?? sentences[0]!;
  return single.slice(0, LONGEST_QUOTE);
}
