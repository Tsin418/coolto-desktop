import type { ClickTargetHint, PressEvidence } from "./browser-click-target.js";
import { moreStepsFollow } from "./browser-next-step.js";
import { keepsASetting } from "./browser-safe-touches.js";
import { asksFor, bareWords, saysPerson, safeWordsOf, type SafeWords } from "./browser-safe-words.js";

/** What a press the assistant may do is for. The kind also says what the page may do right after it. */
export type SafeKind = "answer" | "look" | "undo" | "file" | "link" | "go-on";

export const SENDS = /投递|提交|发送|寄出|送出|申请|应聘|\b(?:submit|send|apply|application)\b/iu;
/** Choosing in a window that is about one of these reaches somebody, or gives something away. */
const REACHES = /沟通|招呼|联系(?!方式|地址|电话)|微信|好友|验证(?:消息|信息)|交换|授权|同意|公开|覆盖|合并|预约|签[署约字]|分享|邀请|订阅|支付|付款|\b(?:chat|message|contact|connect|share|agree|consent|allow|overwrite|merge|book|schedule|sign|pay|subscribe|invite)\b/iu;
/** What is kept under such a title is read by others: "公开个人主页", "写给 HR 的留言". */
const SHOWS = /公开|发布|可见|留言|写给|消息|\b(?:public|publish|visib(?:le|ility)|share|message)\b/iu;
/** In a chat these words alone send what they name. */
const HANDS_OVER = /^(?:(?:在线|附件|我的|电子)?(?:简历|履历|附件|作品集?)|(?:my )?(?:resume|cv|portfolio|attachment|file)s?)$/iu;
/** "不" to these leaves everything as it is. To "保留申请吗？" it would not. */
const NO_IS_SAFE = /删除|移除|清空|放弃|撤[回销]|离开|退出|覆盖|投递|提交|发送|申请|\b(?:delete|remove|discard|withdraw|leave|exit|overwrite|submit|send|apply|cancel)\b/iu;
/** A day under such a heading is an appointment. */
export const BOOKS = /预约|约[面见]|面试|笔试|沟通|通话|到[访场]|来访|参观|参加|签[到约]|场次|\b(?:book|booking|schedule|interview|appointment|call|meeting|visit|slot)\b/iu;
const LEAVES = /离开|退出|放弃|未保存|尚未保存/u;
const NO_ENDS_IT = /保留|继续|留在|仍要|\b(?:keep|stay|continue|still)\b/iu;
/** Next to one of these, "添加" asks for a contact and "编辑" may be another's. */
const PERSON_NEAR = /(?:^|[^\p{L}])(?:hr|hrbp|recruiter|hiring manager)(?![\p{L}])|招聘者|招聘官|招聘经理|猎头|好友|微信|\p{Script=Han}(?:先生|女士)|(?<!\p{Script=Han})\p{Script=Han}经理(?!\p{Script=Han})/iu;
/** "HR 专员 2020.03 - 2022.06" is a job the user had. */
const HAS_DATES = /(?:19|20)\d{2}/u;
const BARE_EDIT = /^(?:继续|再)?(?:添加|新增|增加|新建|添|加|编辑|修改|完善|补充|add|edit|modify)(?:一[个条项段])?(?: (?:another|new|more))?$/iu;
const DID_NOT_LOAD = /加载|网络|超时|连接|服务器|走丢|\b(?:load(?:ing)?|network|connection|offline|timed? ?out)\b/iu;
export const KEEPS_A_DRAFT = /草稿|暂存|draft|下書き|임시/iu;
const FILTERS = /^(?:更多|高级)?筛选(?:条件|职位)?$|^(?:more |all |job )?filters?$/iu;
const GUIDE = /引导|教程|功能介绍|\b(?:guide|tour|tutorial|walkthrough)\b/iu;
const EDITS = /^(?:添加|新增|编辑|修改|完善|补充|填写|add|edit|new)/iu;

/** Whether the window asks if exactly this shall be done. */
const isAskedFor = (text: string, title: string): boolean => new RegExp(`(?:确[定认]|是否|要不?要?|真的)[^。?？]{0,6}${text.replace(/[^\p{L}\p{N}]/gu, ".")}[^。]{0,16}[?？吗]|^\\s*${text.replace(/[^\p{L}\p{N}]/gu, ".")} [^.?]{1,40}\\?`, "iu").test(title);

/** Whether words of this kind may be pressed here: "取消" closes a window, and withdraws in a list. */
function isSafeHere(kind: SafeWords, text: string, hint: ClickTargetHint, evidence: PressEvidence): SafeKind | null {
  const { around } = hint;
  const asked = [hint.question, hint.asks].join(" ");
  const inForm = around ? around.typed + around.chosen > 0 || around.afterForm === true : false;
  const near = [evidence.near, evidence.title, hint.question].join(" ");
  const title = [evidence.title, hint.question].join(" ");
  // There these words are what is said to the other one.
  if (evidence.chat && ["leave", "no", "ok", "save", "name"].includes(kind) && !/^(?:返回|关闭|back$|close$)/iu.test(text) && !(evidence.closes && /^(?:取消|cancel)$/iu.test(text))) return null;
  switch (kind) {
    case "look": return "look";
    case "name": return HANDS_OVER.test(text) ? null : "look";
    case "turn": return !/^\D*\d+\D*$/u.test(text) || (around && ["list", "rows", "calendar"].includes(around.turns)) ? "look" : null;
    case "reset": return evidence.filters ? "look" : null;
    // Under "确认关闭申请？" the word "关闭" is what is asked, and no way out.
    case "leave": return isAskedFor(text, title) ? null : evidence.closes || !/^(?:取消|cancel|キャンセル|キャンセルする|취소|취소하기)$/iu.test(text) && !(evidence.rows && /^(?:关[闭掉]|close|dismiss|閉じる|닫기)$/iu.test(text)) ? "undo" : null;
    case "no": return NO_IS_SAFE.test(asked) && !NO_ENDS_IT.test(asked) ? "undo" : null;
    // "添加联系方式" fills in a form there, and asks the employer elsewhere. "添加" alone is told by what it stands beside.
    case "edit": return BARE_EDIT.test(text) ? (HAS_DATES.test(evidence.near) || !PERSON_NEAR.test(evidence.near)) && (inForm || namesPart(evidence.near)) ? "undo" : null
      : !saysPerson(text) || (around && (around.typed + around.chosen > 1 || around.afterForm)) ? "undo" : null;
    // A draft is kept wherever it stands. What is saved beside "向企业公开我的简历" is shown to them.
    case "save": return SENDS.test(title) || SHOWS.test(title) || !KEEPS_A_DRAFT.test(text) && keepsASetting([evidence.title, evidence.over, ...evidence.near.split("\n")]) ? null : "undo";
    // In a chat a file goes to the other one as soon as it is chosen.
    case "file": return evidence.chat ? null : "file";
    // The window has to say what is picked or written there; a calendar says it by itself.
    case "ok": return FILTERS.test(evidence.title.trim()) ? "look" : !SENDS.test(title) && !REACHES.test(title) && (evidence.typed ? EDITS.test(evidence.title)
      : asksFor(evidence.title) || evidence.picks && !/\p{L}/u.test(evidence.title)) ? "undo" : null;
    case "state": return hint.role === "tab" || evidence.part === "tab" ? "look" : null;
    case "again": return DID_NOT_LOAD.test(near) && !SENDS.test(near) ? "look" : null;
    case "refuse": return /cookie/iu.test(near) ? "undo" : null;
    case "skip": return moreStepsFollow(hint) ? "go-on" : around?.turns === "guide" || GUIDE.test(evidence.title) && !SENDS.test(title) ? "look" : null;
    // "继续填写" beside "离开" stays where it is.
    case "next": return /^继续(?:填写|编辑)$/u.test(text) && LEAVES.test(asked) ? "undo" : null;
  }
}

/** Whether one of the lines is the name of a part of the form, such as "工作经历". */
const namesPart = (near: string): boolean => near.split("\n").some((line) => safeWordsOf(line).includes("name"));

/** One shown text: what it may be pressed as, `known` when its words are recognised but not here. */
export function readText(raw: string, hint: ClickTargetHint, evidence: PressEvidence): { kinds: SafeWords[]; as: SafeKind | null } {
  const text = bareWords(raw);
  const kinds = safeWordsOf(raw);
  for (const kind of kinds) {
    const as = isSafeHere(kind, text, hint, evidence);
    if (as) return { kinds, as };
  }
  return { kinds, as: null };
}
