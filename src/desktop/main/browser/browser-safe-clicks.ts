import { isUserOnlyStatement } from "../../../browser/user-only-statement.js";
import { isArrowOnly } from "./browser-arrow-icon.js";
import type { ClickTargetHint, PressEvidence } from "./browser-click-target.js";
import { plainWords, readableHint, shownBy } from "./browser-click-words.js";
import { goOnWord, turnsSomethingElse } from "./browser-go-on-words.js";
import { moreStepsFollow, whereItLeads } from "./browser-next-step.js";
import { linkSays } from "./browser-safe-links.js";
import { readsAsCommand, saysOtherwise } from "./browser-safe-names.js";
import { bareWords, saysPerson, safeWordsOf, type SafeWords } from "./browser-safe-words.js";

/** What a press the assistant may do is for. The kind also says what the page may do right after it. */
export type SafeKind = "answer" | "look" | "undo" | "file" | "link" | "go-on";
export type SafeClick = { kind: SafeKind; /** Where the link leads. */ to?: string } | { kind: null; why: string };

const EMPTY: PressEvidence = { part: "", asked: "", mates: [], picks: false, title: "", typed: 0, closes: false, filters: false };
const PARTS: Record<Exclude<PressEvidence["part"], "">, SafeKind> = {
  choice: "answer", answer: "answer", entry: "answer", field: "answer", day: "answer",
  page: "look", tab: "look", fold: "look", filter: "look", card: "look",
};
const DOES = "(?:投递|提交|发送|寄出|送出|递交|应聘)";
/** Questions whose answer does something at once, or lets others see the user's data. Asking what was or could be is ordinary. */
const DECIDES = new RegExp([
  `(?:自动|立即|现在|马上|直接|同时|一并|确[定认]|是否|要不要|准备)(?:(?![过了曾的])[^，。?？]){0,6}${DOES}(?!过|了|的)`,
  "(?:自动|立即|现在|马上|直接|确[定认])(?:(?![过了曾的])[^，。?？]){0,4}申请(?!过|了|人|的|材料|表)",
  "(?:授权|允许|同意)[^。?？]{0,20}(?:简历|资料|信息|联系方式|数据|查询|核实|背调|企业|公司|平台|第三方|我们)", "授权(?!专利)",
  "(?:简历|资料|档案|主页)[^。?？]{0,10}(?:公开|可见|开放|隐藏)", "(?:公开|开放|展示|推荐)给|(?:公开|开放)(?:我的|简历|资料)|谁可以(?:看|联系)|加入[^。]{0,8}人才(?:库|社区)",
  // "Ready?" and "都核对好了吗" ask whether to go ahead.
  "(?:核对|检查|准备|确认|填写?|都|想)好了?(?:吗|没|么|[?？])|就这样[^。]{0,4}[吗?？]|没问题了?[吗?？]|最后(?:一步|确认)", "\\b(?:all set|good to go|are you ready|looks? (?:good|right|ok))\\b|^(?:ready|done|finished)\\?",
  "\\b(?:ready|want|sure)\\b[^.?]{0,24}\\b(?:submit|send|apply)\\b", "\\b(?:submit|send|apply)(?: (?:it|this|the|your|my|for|job|role|resume|cv|application))* (?:right )?(?:now|automatically)\\b|\\bauto(?:matically|-)? ?(?:apply|submit|send)\\b",
  "\\b(?:allow|let|permit|authori[sz]e|share)\\b[^.?]{0,40}\\b(?:us|recruiters?|employers?|compan(?:y|ies)|third part(?:y|ies)|profile|resume|data)\\b", "\\bvisib(?:le|ility)\\b|\\bdiscoverable\\b|\\btalent (?:pool|community|network)\\b",
].join("|"), "iu");

/** Whether answering this question decides something that is the user's: to send, to authorise, to be seen. */
export function decidesNow(asked: string): boolean {
  const said = plainWords(asked);
  return DECIDES.test(said) || isUserOnlyStatement(said);
}

/** What a card in a list of jobs says: a title, the pay, the experience. A list of resumes or chats is none. */
const JOB = /工程师|经理|专员|实习|设计师|分析师|产品|运营|开发|算法|顾问|主管|总监|销售|助理|会计|研究员|架构师|讲师|编辑|\d+ ?(?:k|千|万)|元[/／]|薪|面议|经验不限|\d+ ?[-~–] ?\d+ ?年|应届|\b(?:engineer|manager|developer|designer|analyst|intern(?:ship)?|specialist|lead|director|scientist|consultant|associate|coordinator|representative|full[- ]time|part[- ]time|remote)\b/iu;
const NO_JOB = /简历|附件|沟通|消息|\.(?:pdf|docx?)\b|\b(?:resume|cv|message)\b/iu;

const SENDS = /投递|提交|发送|寄出|送出|申请|应聘|\b(?:submit|send|apply|application)\b/iu;
/** Choosing in a window that is about one of these reaches somebody, or gives something away. */
const REACHES = /沟通|招呼|联系(?!方式|地址|电话)|微信|好友|验证(?:消息|信息)|交换|授权|同意|公开|覆盖|合并|预约|签[署约字]|分享|邀请|订阅|支付|付款|\b(?:chat|message|contact|connect|share|agree|consent|allow|overwrite|merge|book|schedule|sign|pay|subscribe|invite)\b/iu;
/** In a chat these words alone send what they name. */
const HANDS_OVER = /^(?:(?:在线|附件|我的|电子)?(?:简历|履历|附件|作品集?)|(?:my )?(?:resume|cv|portfolio|attachment|file)s?)$/iu;
/** "不" to these leaves everything as it is. To "保留申请吗？" it would not. */
const NO_IS_SAFE = /删除|移除|清空|放弃|撤[回销]|离开|退出|覆盖|投递|提交|发送|申请|\b(?:delete|remove|discard|withdraw|leave|exit|overwrite|submit|send|apply|cancel)\b/iu;
const NO_ENDS_IT = /保留|继续|留在|仍要|\b(?:keep|stay|continue|still)\b/iu;
const EDITS = /^(?:添加|新增|编辑|修改|完善|补充|填写|add|edit|new)/iu;

/** Whether words of this kind may be pressed here. */
function isSafeHere(kind: SafeWords, text: string, hint: ClickTargetHint, evidence: PressEvidence): SafeKind | null {
  const { around } = hint;
  const asked = [hint.question, hint.asks].join(" ");
  switch (kind) {
    case "look": return "look";
    case "name": return HANDS_OVER.test(text) ? null : "look";
    case "turn": return !/^\D*\d+\D*$/u.test(text) || (around && ["list", "rows", "calendar"].includes(around.turns)) ? "look" : null;
    case "reset": return evidence.filters ? "look" : null;
    case "leave": return !/^(?:取消|cancel|キャンセル|キャンセルする|취소|취소하기)$/iu.test(text) || evidence.closes ? "undo" : null;
    case "no": return NO_IS_SAFE.test(asked) && !NO_ENDS_IT.test(asked) ? "undo" : null;
    // "添加联系方式" fills in a form there, and asks the employer elsewhere.
    case "edit": return !saysPerson(text) || (around && (around.typed + around.chosen > 1 || around.afterForm)) ? "undo" : null;
    case "save": return SENDS.test([evidence.title, hint.question].join(" ")) ? null : "undo";
    case "file": return "file";
    case "ok": return !SENDS.test([evidence.title, hint.question].join(" ")) && !REACHES.test([evidence.title, hint.question].join(" ")) && (evidence.picks && !evidence.typed ||
      evidence.typed > 0 && EDITS.test(evidence.title)) ? "undo" : null;
    case "skip": return moreStepsFollow(hint) ? "go-on" : around?.turns === "guide" ? "look" : null;
    case "next": return null;
  }
}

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
  const { part, asked, mates } = evidence;
  const shown = shownBy(hint);
  const unknown = (text: string): SafeClick => ({ kind: null, why: whyNot(text.slice(0, 40), safeWordsOf(text)) });
  if (["choice", "answer", "entry"].includes(part) && decidesNow(asked)) {
    return { kind: null, why: `它回答的是「${plainWords(asked).slice(0, 60)}」，这要由用户自己决定` };
  }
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
  if (part && !(part === "card" && (!JOB.test(asked) || NO_JOB.test(asked)))) {
    // The other names of a field say what it asks: "申请职位类别".
    const said = part === "field" ? [hint.text ?? ""] : part === "answer" && !mates.length ? [] : shown;
    const command = said.find(readsAsCommand);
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

/** Words that are known, only not from where they stand here, are not called unknown. */
function whyNot(text: string, kinds: readonly SafeWords[]): string {
  if (kinds.includes("next") || kinds.includes("skip")) return `页面没有写明「${text}」后面还有步骤`;
  return kinds.length ? `从「${text}」和它周围看不出点了会改掉或定下什么` : `认不出「${text}」点了会做什么`;
}

const goesOn = (text: string): boolean => safeWordsOf(text).includes("next");
