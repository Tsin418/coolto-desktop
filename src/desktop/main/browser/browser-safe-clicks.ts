import { isArrowOnly } from "./browser-arrow-icon.js";
import type { ClickTargetHint, PressEvidence } from "./browser-click-target.js";
import { plainWords, readableHint, shownBy } from "./browser-click-words.js";
import { goOnWord, turnsSomethingElse } from "./browser-go-on-words.js";
import { moreStepsFollow, whereItLeads } from "./browser-next-step.js";
import { addressesSomebody, answerDoes, APART, asksFacts, choosingSends, decidesNow, setsState, speaks, whyNotTick } from "./browser-safe-answers.js";
import { linkSays } from "./browser-safe-links.js";
import { readsAsCommand, saysOtherwise } from "./browser-safe-names.js";
import { asksFor, bareWords, saysPerson, safeWordsOf, type SafeWords } from "./browser-safe-words.js";

export { decidesNow } from "./browser-safe-answers.js";

/** What a press the assistant may do is for. The kind also says what the page may do right after it. */
export type SafeKind = "answer" | "look" | "undo" | "file" | "link" | "go-on";
export type SafeClick = { kind: SafeKind; /** Where the link leads. */ to?: string } | { kind: null; why: string };

const EMPTY: PressEvidence = { part: "", asked: "", mates: [], picks: false, title: "", typed: 0, closes: false, filters: false, alone: "", chat: false, sends: false, near: "", rows: false };
const PARTS: Record<Exclude<PressEvidence["part"], "">, SafeKind> = {
  choice: "answer", answer: "answer", entry: "answer", field: "answer", day: "answer",
  page: "look", tab: "look", fold: "look", filter: "look", card: "look",
};
/** What a card in a list of jobs says: a title, the pay, the experience. A list of resumes or chats is none. */
const JOB = /工程师|经理|专员|实习|设计师|分析师|产品|运营|开发|算法|顾问|主管|总监|销售|助理|会计|研究员|架构师|讲师|编辑|\d+ ?(?:k|千|万)|元[/／]|薪|面议|经验不限|\d+ ?[-~–] ?\d+ ?年|应届|\b(?:engineer|manager|developer|designer|analyst|intern(?:ship)?|specialist|lead|director|scientist|consultant|associate|coordinator|representative|full[- ]time|part[- ]time|remote)\b/iu;
const NO_JOB = /简历|附件|沟通|消息|聊|联系|招呼|\.(?:pdf|docx?)\b|\b(?:resume|cv|message|chat|talk)\b|^\p{Script=Han}(?:经理|总监|主管)(?!\p{Script=Han})/iu;

const SENDS = /投递|提交|发送|寄出|送出|申请|应聘|\b(?:submit|send|apply|application)\b/iu;
/** Choosing in a window that is about one of these reaches somebody, or gives something away. */
const REACHES = /沟通|招呼|联系(?!方式|地址|电话)|微信|好友|验证(?:消息|信息)|交换|授权|同意|公开|覆盖|合并|预约|签[署约字]|分享|邀请|订阅|支付|付款|\b(?:chat|message|contact|connect|share|agree|consent|allow|overwrite|merge|book|schedule|sign|pay|subscribe|invite)\b/iu;
/** What is kept under such a title is read by others: "公开个人主页", "写给 HR 的留言". */
const SHOWS = /公开|发布|可见|留言|写给|消息|\b(?:public|publish|visib(?:le|ility)|share|message)\b/iu;
/** In a chat these words alone send what they name. */
const HANDS_OVER = /^(?:(?:在线|附件|我的|电子)?(?:简历|履历|附件|作品集?)|(?:my )?(?:resume|cv|portfolio|attachment|file)s?)$/iu;
/** "不" to these leaves everything as it is. To "保留申请吗？" it would not. */
const NO_IS_SAFE = /删除|移除|清空|放弃|撤[回销]|离开|退出|覆盖|投递|提交|发送|申请|\b(?:delete|remove|discard|withdraw|leave|exit|overwrite|submit|send|apply|cancel)\b/iu;
/** A day under such a heading is an appointment. */
const BOOKS = /预约|约[面见]|面试|笔试|沟通|通话|\b(?:book|booking|schedule|interview|appointment|call|meeting)\b/iu;
const LEAVES = /离开|退出|放弃|未保存|尚未保存/u;
const NO_ENDS_IT = /保留|继续|留在|仍要|\b(?:keep|stay|continue|still)\b/iu;
/** Next to one of these, "添加" asks for a contact and "编辑" may be another's. */
const PERSON_NEAR = /(?:^|[^\p{L}])(?:hr|hrbp|recruiter|hiring manager)(?![\p{L}])|招聘者|招聘官|招聘经理|猎头|好友|微信|\p{Script=Han}(?:先生|女士)|(?<!\p{Script=Han})\p{Script=Han}经理(?!\p{Script=Han})/iu;
/** "HR 专员 2020.03 - 2022.06" is a job the user had. */
const HAS_DATES = /(?:19|20)\d{2}/u;
const BARE_EDIT = /^(?:继续|再)?(?:添加|新增|增加|新建|添|加|编辑|修改|完善|补充|add|edit|modify)(?:一[个条项段])?(?: (?:another|new|more))?$/iu;
const DID_NOT_LOAD = /加载|网络|超时|连接|服务器|走丢|\b(?:load(?:ing)?|network|connection|offline|timed? ?out)\b/iu;
const EDITS = /^(?:添加|新增|编辑|修改|完善|补充|填写|add|edit|new)/iu;

/** Whether the window asks if exactly this shall be done. */
const isAskedFor = (text: string, title: string): boolean => new RegExp(`(?:确[定认]|是否|要不?要?|真的)[^。?？]{0,6}${text.replace(/[^\p{L}\p{N}]/gu, ".")}[^。]{0,16}[?？吗]|^\\s*${text.replace(/[^\p{L}\p{N}]/gu, ".")} [^.?]{1,40}\\?`, "iu").test(title);

/** Whether words of this kind may be pressed here. */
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
    case "save": return SENDS.test(title) || SHOWS.test(title) ? null : "undo";
    // In a chat a file goes to the other one as soon as it is chosen.
    case "file": return evidence.chat ? null : "file";
    // The window has to say what is picked or written there; a calendar says it by itself.
    case "ok": return !SENDS.test(title) && !REACHES.test(title) && (evidence.typed ? EDITS.test(evidence.title)
      : asksFor(evidence.title) || evidence.picks && !/\p{L}/u.test(evidence.title)) ? "undo" : null;
    case "state": return hint.role === "tab" ? "look" : null;
    case "again": return DID_NOT_LOAD.test(near) && !SENDS.test(near) ? "look" : null;
    case "refuse": return /cookie/iu.test(near) ? "undo" : null;
    case "skip": return moreStepsFollow(hint) ? "go-on" : around?.turns === "guide" ? "look" : null;
    // "继续填写" beside "离开" stays where it is.
    case "next": return /^继续(?:填写|编辑)$/u.test(text) && LEAVES.test(asked) ? "undo" : null;
  }
}

/** Whether one of the lines is the name of a part of the form, such as "工作经历". */
const namesPart = (near: string): boolean => near.split("\n").some((line) => safeWordsOf(line).includes("name"));

/** One shown text: what it may be pressed as, `known` when its words are recognised but not here. */
function readText(raw: string, hint: ClickTargetHint, evidence: PressEvidence): { kinds: SafeWords[]; as: SafeKind | null } {
  const text = bareWords(raw);
  const kinds = safeWordsOf(raw);
  for (const kind of kinds) {
    const as = isSafeHere(kind, text, hint, evidence);
    if (as) return { kinds, as };
  }
  return { kinds, as: null };
}

const ONLY_SIGNS = /^[^\p{L}\p{N}]*$/u;
const CLOSE_SIGN = /^[×✕✖╳xX]$/u;

/**
 * Whether the assistant may press this, because it is one of the kinds of button it knows. Asked only
 * after `evaluateClickTarget` has let it pass; whatever is not recognised is the user's to press.
 */
export function safeClick(raw: ClickTargetHint): SafeClick {
  const hint = readableHint(raw);
  const evidence = hint.evidence ?? EMPTY;
  const result = ownKind(hint, evidence);
  if (!result.kind) return result;
  const kinds = shownBy(hint).flatMap(safeWordsOf);
  const others = [hint, ...(hint.reaches ?? []).map(readableHint)];
  for (const each of others) {
    const other = saysOtherwise(each, kinds);
    if (other) return { kind: null, why: `按钮写着「${nameOf(hint)}」，网页代码里却叫「${other}」，两边对不上` };
  }
  const odd = others.slice(1).flatMap(shownBy).find((text) => !agrees(text, hint, evidence));
  return odd ? { kind: null, why: `它外面还有一个「${odd.slice(0, 40)}」，点了会一起按下，看不出会做什么` } : result;
}

const nameOf = (hint: ClickTargetHint): string => (shownBy(hint)[0] ?? "").slice(0, 40);

/** Text of a button around this one: the same words, or words that are known as well. */
function agrees(text: string, hint: ClickTargetHint, evidence: PressEvidence): boolean {
  if (ONLY_SIGNS.test(text) || readText(text, hint, evidence).as || goOnWord({ ...hint, ariaLabel: "", text, title: "", says: [] })) return true;
  const own = shownBy(hint).map(bareWords);
  return (own.some((said) => said && text.includes(said)) || evidence.part !== "") && !readsAsCommand(text);
}

function ownKind(hint: ClickTargetHint, evidence: PressEvidence): SafeClick {
  const { asked, mates } = evidence;
  const shown = shownBy(hint);
  const unknown = (text: string): SafeClick => ({ kind: null, why: whyNot(text.slice(0, 40), safeWordsOf(text)) });
  const part = evidence.part;
  if (part === "choice" || part === "answer" || part === "entry") {
    const why = whyNotAnswer(hint, evidence, shown);
    if (why) return { kind: null, why };
  }
  const atOnce = ["choice", "answer", "entry"].includes(part) && !evidence.alone ? worksAtOnce(hint, evidence, asked) : "";
  if (part === "choice" && atOnce) return { kind: null, why: atOnce };
  if (part === "day" && !isAskedInForm(hint, evidence) && BOOKS.test([evidence.near, evidence.title, asked].join(" "))) return { kind: null, why: "点了这一天可能就约好了，要由用户自己定" };
  if (part === "choice" || part === "day" || part === "page") return { kind: PARTS[part] };
  if (goOnWord(hint)) {
    if (turnsSomethingElse(hint, goOnWord(hint))) return { kind: "look" };
    if (whereItLeads(hint) === "more" && shown.every((text) => goesOn(text) || readText(text, hint, evidence).as)) return { kind: "go-on" };
  }
  const link = linkSays(hint);
  if (link) return link.why !== undefined ? { kind: null, why: link.why } : { kind: "link", to: link.to };
  if (part === "answer" && mates.some((mate) => readsAsCommand(mate) || safeWordsOf(mate).some((kind) => ["leave", "save", "edit", "next"].includes(kind)))) {
    return unknown(nameOf(hint));
  }
  if (atOnce) return { kind: null, why: atOnce };
  if (part && !(part === "card" && (!JOB.test(asked) || NO_JOB.test(asked)))) {
    // The other names of a field say what it asks: "申请职位类别".
    const said = part === "field" ? [hint.text ?? ""] : part === "answer" && !mates.length ? [] : shown;
    const command = said.find((text) => readsAsCommand(text) || part === "card" && text.length <= 60 && text.split(APART).some((each) => readsAsCommand(each ?? "")));
    // What a menu offers is pressed only when its words are known.
    if (!command || readText(command, hint, evidence).as) return { kind: PARTS[part] };
    return unknown(command);
  }
  const words = shown.filter((text) => !ONLY_SIGNS.test(text));
  if (!words.length) {
    if (evidence.closes && shown.some((text) => CLOSE_SIGN.test(text))) return { kind: "undo" };
    return { kind: null, why: isArrowOnly(hint) || shown.length ? "它只有一个符号，没有写会做什么" : "它没有可读的文字" };
  }
  if (evidence.closes && words.every((text) => CLOSE_SIGN.test(text))) return { kind: "undo" };
  const read = words.map((text) => ({ text, ...readText(text, hint, evidence) }));
  const main = read.find(({ as }) => as);
  // A tooltip may say the same at length: "展开" with "展开剩余 5 段工作经历".
  const odd = read.find(({ as, text }) => !as && !(main && text.length <= 80 && text.includes(bareWords(main.text)) && !readsAsCommand(text) && !SENDS.test(text)));
  return main && !odd ? { kind: main.as! } : unknown((odd ?? read[0]!).text);
}

const LOOKS_FOR = /搜|查找|筛选|排序|\b(?:search|filter|sort|find)\b/iu;
/** Beside other questions, or with a button that sends it, choosing an answer does nothing by itself. What a search offers may. */
function isAskedInForm({ around }: ClickTargetHint, { asked, sends }: PressEvidence): boolean {
  const questions = around ? around.typed + around.chosen : 0;
  return !LOOKS_FOR.test(asked) && (questions > 1 || questions > 0 && sends);
}

/** Outside a form, and it does not ask what an application asks. A filter and a search only change what is listed. */
function worksAtOnce(hint: ClickTargetHint, evidence: PressEvidence, asked: string): string {
  // What the browser itself sends with a form is held back there. Which resume goes out is judged by itself.
  if (hint.inForm && hint.tagName === "INPUT" && hint.type === "radio" || evidence.filters || isAskedInForm(hint, evidence) || !/\p{L}/u.test(asked) || LOOKS_FOR.test(asked) || choosingSends(asked, false)) return "";
  return setsState(asked) || !asksFacts(asked) ? `「${plainWords(asked).slice(0, 60)}」不在表单里，选了就会生效，看不出会改掉什么` : "";
}

/** Why this answer is the user's to give, else "". What it is drawn as does not make it harmless. */
function whyNotAnswer(hint: ClickTargetHint, evidence: PressEvidence, shown: readonly string[]): string {
  const { asked, alone } = evidence;
  // The value of a tick is "on"; nobody sees it.
  const seen = hint.tagName === "INPUT" && ["checkbox", "radio"].includes(hint.type ?? "") ? shownBy({ ...hint, value: "" }) : shown;
  if (evidence.chat && !evidence.filters || speaks(asked) || !alone && !isAskedInForm(hint, evidence) && addressesSomebody(seen)) return "它在和别人的对话里，点了就会当作消息发出去";
  if (decidesNow(asked)) return `它回答的是「${plainWords(asked).slice(0, 60)}」，这要由用户自己决定`;
  if (choosingSends(asked, evidence.sends)) return `它回答的是「${plainWords(asked).slice(0, 60)}」，旁边没有别的发送按钮，选了可能就会发出去`;
  if (alone) return whyNotTick(seen, evidence, (hint.around?.typed ?? 0) > 0);
  const does = answerDoes(seen, asked, isAskedInForm(hint, evidence) ? "form" : "alone");
  return does ? `「${does}」不是答案，选了就会去做这件事` : "";
}

/** The same for an entry of the list of a field, picked for the answer the user gave. `label`: the name of the field. */
export function whyNotEntry(raw: ClickTargetHint, label = ""): string {
  const hint = readableHint(raw);
  const evidence = hint.evidence ?? EMPTY;
  const asked = [label, evidence.asked].filter(Boolean).join(" ");
  return whyNotAnswer(hint, { ...evidence, asked, alone: "" }, shownBy(hint)) || worksAtOnce(hint, evidence, asked);
}

/** A native list, whose entries are never pressed: why choosing in it is the user's, else "". */
export function whyNotChoose(raw: ClickTargetHint, label: string): string {
  const hint = readableHint(raw);
  const evidence = hint.evidence ?? EMPTY;
  if (choosingSends(label, evidence.sends)) return "旁边没有别的发送按钮，选了可能就会发出去";
  return worksAtOnce(hint, evidence, label).replace(/^「.*」/u, "");
}

/** Words that are known, only not from where they stand here, are not called unknown. */
function whyNot(text: string, kinds: readonly SafeWords[]): string {
  if (kinds.includes("next") || kinds.includes("skip")) return `页面没有写明「${text}」后面还有步骤`;
  return kinds.length ? `从「${text}」和它周围看不出点了会改掉或定下什么` : `认不出「${text}」点了会做什么`;
}

const goesOn = (text: string): boolean => safeWordsOf(text).includes("next");
