import type { InterviewType } from "../tracker/child-types.js";

/** What a notice says, told from fixed phrases. Null when nothing, or more than one thing, fits. */
export type NoticeKind =
  | "rejected" | "offer" | "canceled" | "changed" | "invited" | "assessment" | "confirmed" | "screening";

/** "如需改期请联系我们" is an offer of help, no news; "周五下午有空来面试吗" is no appointment yet. */
const CONDITION = /[吗嘛么]$|有空|方便(?:的话|时|吗|面试|参加|过来)|哪天|什么时候|\bare you (?:available|free)\b|如果|如需|如有|如您|如无|如未|如不|如遇|如因|假如|倘若|若您?|万一|否则|是否|\b(?:if|should you|in case|unless|whether)\b/iu;
/** Events an applicant can visit; "现场面试" in their text is no invitation of the user. */
const EVENT = /宣讲会|双选会|招聘会|直播|开放日|\b(?:career fair|info(?:rmation)? session|webinar|open day)\b/iu;
/** Takes back something said before, which nobody can tell from this text alone. */
const TAKEN_BACK = /照常|误发|发错|更正|作废|忽略(?!.{0,2}[本此该])|\b(?:disregard|ignore)\b/iu;
/** What is over already: "您已通过笔试" invites to no test. */
const PAST = /已(?:经)?(?:通过|完成|结束)|通过了|顺利通过|恭喜您?通过|(?:have|has) (?:passed|completed)/iu;

const INTERVIEW = /面试|初试|复试|面谈|[一二三四终群初]面(?!试|之|积|议|向|对|板|包|部|料)|\binterview(?:s|ing)?\b/iu;
const TEST = /笔试|测评|机考|在线(?:考试|编程|测试)|\b(?:online|coding|skills?) (?:assessment|test|challenge)\b|\bassessment\b/iu;
export const AI_INTERVIEW = /AI\s*(?:视频)?(?:面试|初面|面)|智能面试|\bAI(?:-based)? interview\b/iu;
const REJECTED = new RegExp([
  "很遗憾|遗憾(?:地|的是)|未能(?:进入|通过|入选)|(?:未|没有|没)通过(?:本次|此次|我司|我们的|简历|初|面试|笔试|测评|筛选|评估|审核|，|$)|(?:经历|背景|岗位|职位|需求|要求).{0,12}(?:暂不|不太?)(?:匹配|合适|符合)|不予录用",
  "\\bunfortunately\\b|\\bregret to inform\\b|\\bnot (?:be )?(?:mov(?:e|ing)|proceed(?:ing)?) (?:forward|ahead|with)\\b|\\bdecided (?:not to|to (?:move|go) (?:forward|ahead) with other)\\b|\\bother candidates\\b",
].join("|"), "iu");
const OFFER = new RegExp([
  "录用通知|录用意向|录取通知|决定录用|正式录用|被(?:我司|我们|公司)?(?:录用|录取)|录用为|恭喜[您你].{0,10}获得.{0,8}offer|(?:发放|发出|发送).{0,10}(?:offer|录用)",
  "\\b(?:pleased|delighted|happy|excited|thrilled) to (?:offer you|extend)\\b|\\boffer letter\\b",
].join("|"), "iu");
const CANCELED = /(?:面试|笔试|测评).{0,16}取消|取消.{0,16}(?:面试|笔试|测评)|\binterview\b.{0,60}\bcancell?ed\b|\bcancel(?:l?ed|ling)?\b.{0,40}\binterview\b/iu;
const CHANGED = /改期|改(?:为|到|至|在)|(?:调整|变更|提前)(?:为|到|至)|推迟|延期|延后|顺延|\bre-?schedul(?:e|ed|ing)\b|\bpostponed\b|\bmoved to\b/iu;
const CONFIRMED = new RegExp([
  "(?:已|成功)(?:经|成功)?(?:收到|接收|投递)|投递成功|感谢您?(?:的)?(?:投递|应聘|申请)",
  "\\b(?:received your application|thank(?:s| you) for (?:applying|your application)|application (?:has been |was )?(?:received|submitted))\\b",
].join("|"), "iu");
const SCREENING = /(?:简历|材料|申请).{0,8}(?:正在|进入|已进入|处于).{0,6}(?:筛选|评估|审核)|通过.{0,6}(?:简历)?(?:初筛|筛选|评估)|\bunder review\b|\breviewing your application\b/iu;

export interface NoticeSentence { text: string; condition: boolean; past: boolean }

/** The sentences of a notice; a comma stays inside its sentence. */
export function noticeSentences(text: string): NoticeSentence[] {
  return text.split(/[。！？!?；;\n]+|\.(?=\s)/u).map((item) => item.trim()).filter(Boolean)
    .map((item) => ({ text: item, condition: CONDITION.test(item), past: PAST.test(item) }));
}

/** `timed`: the notice names a time for something that takes place. */
export function noticeKind(sentences: readonly NoticeSentence[], timed: boolean): NoticeKind | null {
  const facts = sentences.filter((item) => !item.condition).map((item) => item.text);
  const says = (pattern: RegExp): boolean => facts.some((item) => pattern.test(item));
  if (says(EVENT) || says(TAKEN_BACK)) return null;
  // "笔试已通过，邀请您参加面试": only what lies ahead tells which of the two it is.
  const ahead = sentences.filter((item) => !item.condition).flatMap((item) =>
    item.text.split(/[，,]/u)).filter((item) => !PAST.test(item)).join("\n");
  const [interview, test] = [INTERVIEW.test(ahead), TEST.test(ahead)];
  const answers = ([["rejected", REJECTED], ["offer", OFFER], ["canceled", CANCELED]] as const)
    .filter(([, pattern]) => says(pattern)).map(([kind]) => kind);
  if (answers.length > 1) return null;
  if (answers[0] === "canceled") return timed && says(CHANGED) ? null : "canceled";
  if (answers[0]) return timed ? null : answers[0];
  if (interview || test) {
    if (interview && test) return null;
    if (says(CHANGED)) return timed ? "changed" : null;
    // An AI interview is taken like a test: alone, before a deadline.
    return timed ? "invited" : test || AI_INTERVIEW.test(ahead) ? "assessment" : says(SCREENING) ? "screening" : null;
  }
  if (timed) return null;
  if (says(SCREENING)) return "screening";
  return says(CONFIRMED) ? "confirmed" : null;
}

const TYPES: readonly [InterviewType, RegExp][] = [
  ["assessment", TEST],
  ["ai", AI_INTERVIEW],
  ["group", /群面|群体面试|小组面试|无领导小组|集体面试|\bgroup (?:interview|discussion)\b/iu],
  ["case", /案例面试|\bcase interview\b/iu],
  ["hr", /HR\s*面|人力(?:资源)?面试|\bHR interview\b|\b(?:recruiter|HR) (?:call|screen)\b/iu],
  ["technical", /技术面|专业面试?|\btechnical (?:interview|screen)\b/iu],
  ["phone", /电话(?:面试|沟通|初面)|\b(?:phone|telephone) (?:interview|call|screen)\b/iu],
  ["video", /视频(?:面试|会议|面)|线上面试|远程面试|腾讯会议|飞书(?:会议|视频)|钉钉(?:会议|视频)|\bvideo (?:interview|call)\b|\bzoom\b|\b(?:microsoft )?teams\b|\bgoogle meet\b/iu],
  ["onsite", /现场面试|线下面试|[到来]我?(?:公司|司|店|现场|场)(?:参加)?面试|面试(?:地点|地址)|\bon-?site\b|\bin[- ]person\b/iu],
];

/** The kind of talk, by the words of the notice; the first in the list wins over how it is held. */
export function noticeInterviewType(sentences: readonly NoticeSentence[]): InterviewType {
  const text = sentences.flatMap((item) => item.text.split(/[，,]/u)).filter((item) => !PAST.test(item)).join("\n");
  return TYPES.find(([, pattern]) => pattern.test(text))?.[0] ?? "other";
}

const ROUNDS: readonly [number, RegExp][] = [
  [1, /(?<![一二三四五六七八九十])一面(?!之|积|对)|初试|初面|第\s*[一1]\s*(?:轮|次面)|\bfirst[- ]round\b/iu],
  [2, /(?<![十])二面(?!角)|复试|第\s*[二2]\s*(?:轮|次面)|\bsecond[- ]round\b/iu],
  [3, /(?<![十])三面(?!角)|第\s*[三3]\s*(?:轮|次面)|\bthird[- ]round\b/iu],
  [4, /(?<![十])四面(?!八|体)|第\s*[四4]\s*(?:轮|次面)|\bfourth[- ]round\b/iu],
];

/** The round a notice names, when it names one. */
export function noticeRound(sentences: readonly NoticeSentence[]): number | undefined {
  const text = sentences.flatMap((item) => item.text.split(/[，,]/u)).filter((item) => !PAST.test(item)).join("\n");
  const named = ROUNDS.filter(([, pattern]) => pattern.test(text));
  return named.length === 1 ? named[0]![0] : undefined;
}
