import { isArrowOnly } from "./browser-arrow-icon.js";
import type { ClickTargetHint, PressEvidence } from "./browser-click-target.js";
import { plainWords, readableHint, shownBy } from "./browser-click-words.js";
import { goOnWord, turnsSomethingElse } from "./browser-go-on-words.js";
import { whereItLeads } from "./browser-next-step.js";
import { pressMeans } from "./browser-press-means.js";
import { addressesSomebody, answerDoes, APART, asksFacts, choosingSends, decidesNow, setsState, speaks, whyNotTick } from "./browser-safe-answers.js";
import { BOOKS, readText, SENDS, type SafeKind } from "./browser-safe-here.js";
import { linkSays } from "./browser-safe-links.js";
import { readsAsCommand, saysOtherwise } from "./browser-safe-names.js";
import { headsADecision, touches, yesTellsAFact } from "./browser-safe-touches.js";
import { asksFor, bareWords, safeWordsOf, type SafeWords } from "./browser-safe-words.js";

export { decidesNow } from "./browser-safe-answers.js";
export type { SafeKind } from "./browser-safe-here.js";
export type SafeClick = { kind: SafeKind; /** Where the link leads. */ to?: string } | { kind: null; why: string };

const EMPTY: PressEvidence = { part: "", asked: "", mates: [], picks: false, title: "", typed: 0, closes: false, filters: false, alone: "", chat: false, sends: false, near: "", rows: false, over: "" };
const PARTS: Record<Exclude<PressEvidence["part"], "">, SafeKind> = {
  choice: "answer", answer: "answer", entry: "answer", pick: "answer", field: "answer", day: "answer",
  page: "look", tab: "look", fold: "look", filter: "look", card: "look",
};
/** What a card in a list of jobs says: a title, the pay, the experience. A list of resumes or chats is none. */
const JOB = /工程师|经理|专员|实习|设计师|分析师|产品|运营|开发|算法|顾问|主管|总监|销售|助理|会计|研究员|架构师|讲师|编辑|\d+ ?(?:k|千|万)|元[/／]|薪|面议|经验不限|\d+ ?[-~–] ?\d+ ?年|应届|\b(?:engineer|manager|developer|designer|analyst|intern(?:ship)?|specialist|lead|director|scientist|consultant|associate|coordinator|representative|full[- ]time|part[- ]time|remote)\b/iu;
const NO_JOB = /简历|附件|沟通|消息|聊|联系|招呼|\.(?:pdf|docx?)\b|\b(?:resume|cv|message|chat|talk)\b|^\p{Script=Han}(?:经理|总监|主管)(?!\p{Script=Han})/iu;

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
  const means = pressMeans(hint, evidence, isAskedInForm(hint, evidence));
  if (means) return { kind: null, why: saidByPage(means) };
  const kinds = shownBy(hint).flatMap(safeWordsOf);
  const others = [hint, ...(hint.reaches ?? []).map(readableHint)];
  for (const each of others) {
    const other = saysOtherwise(each, kinds);
    if (other) return { kind: null, why: `按钮写着「${nameOf(hint)}」，网页代码里却叫「${other}」，两边对不上` };
  }
  const odd = others.slice(1).flatMap(shownBy).find((text) => !agrees(text, hint, evidence));
  return odd ? { kind: null, why: `它外面还有一个「${odd.slice(0, 40)}」，点了会一起按下，看不出会做什么` } : result;
}

const saidByPage = (means: string): string => `网页写着「${means.slice(0, 60)}」，这要由用户自己决定`;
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
  if (part === "choice" || part === "answer" || part === "entry" || part === "pick") {
    const why = whyNotAnswer(hint, evidence, shown);
    if (why) return { kind: null, why };
  }
  const near = [evidence.near, evidence.title, evidence.over, asked].join(" ");
  const atOnce = ["choice", "answer", "entry", "pick"].includes(part) && !evidence.alone ? worksAtOnce(hint, evidence, asked) : "";
  if (part === "choice" && atOnce) return { kind: null, why: atOnce };
  if (part === "day" && !isAskedInForm(hint, evidence) && (BOOKS.test(near) || evidence.alone === "day" && !(hint.around?.typed || hint.around?.chosen))) return { kind: null, why: "点了这一天可能就约好了，要由用户自己定" };
  if (part === "pick" && (!asksFor(asked) || BOOKS.test([near, hint.question].join(" ")))) return unknown(nameOf(hint));
  if (["tab", "filter", "card"].includes(part) && headsADecision(evidence.over)) return { kind: null, why: `它上面写着「${plainWords(evidence.over).slice(0, 60)}」，这要由用户自己决定` };
  if (part === "choice" || part === "day" || part === "page") return { kind: PARTS[part] };
  if (goOnWord(hint)) {
    if (turnsSomethingElse(hint, goOnWord(hint))) return { kind: "look" };
    if (whereItLeads(hint) === "more" && shown.every((text) => goesOn(text) || readText(text, hint, evidence).as)) return { kind: "go-on" };
  }
  const link = linkSays(hint);
  if (link) return link.why !== undefined ? { kind: null, why: link.why } : { kind: "link", to: link.to };
  const isYes = (text: string) => /^yes$/iu.test(bareWords(text)) && (part === "entry" || part === "answer" && isAskedInForm(hint, evidence)) && yesTellsAFact(asked);
  if (part === "answer" && mates.some((mate) => readsAsCommand(mate) && !isYes(mate) || safeWordsOf(mate).some((kind) => ["leave", "save", "edit", "next"].includes(kind)))) {
    return unknown(nameOf(hint));
  }
  if (atOnce) return { kind: null, why: atOnce };
  if (part && !(part === "card" && (!JOB.test(asked) || NO_JOB.test(asked)))) {
    // The other names of a field say what it asks: "申请职位类别".
    const said = part === "field" ? [hint.text ?? ""] : part === "answer" && !mates.length ? [] : shown;
    const isShape = part === "tab" || part === "filter" || part === "fold";
    const command = said.find((text) => readsAsCommand(text) && !isYes(text) || isShape && touches(text) || part === "card" && text.length <= 60 && text.split(APART).some((each) => readsAsCommand(each ?? "")));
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
  return setsState(asked) || !asksFacts(asked) || headsADecision(asked) ? `「${plainWords(asked).slice(0, 60)}」不在表单里，选了就会生效，看不出会改掉什么` : "";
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
  const means = pressMeans(hint, { ...evidence, asked }, isAskedInForm(hint, evidence));
  return whyNotAnswer(hint, { ...evidence, asked, alone: "" }, shownBy(hint)) || worksAtOnce(hint, evidence, asked) || (means && saidByPage(means));
}

/** A native list, whose entries are never pressed: why choosing in it is the user's, else "". */
export function whyNotChoose(raw: ClickTargetHint, label: string): string {
  const hint = readableHint(raw);
  const evidence = hint.evidence ?? EMPTY;
  if (choosingSends(label, evidence.sends)) return "旁边没有别的发送按钮，选了可能就会发出去";
  const means = pressMeans(hint, { ...evidence, part: "choice", asked: label }, isAskedInForm(hint, evidence));
  return worksAtOnce(hint, evidence, label).replace(/^「.*」/u, "") || (means && saidByPage(means));
}

/** Words that are known, only not from where they stand here, are not called unknown. */
function whyNot(text: string, kinds: readonly SafeWords[]): string {
  if (kinds.includes("next") || kinds.includes("skip")) return `页面没有写明「${text}」后面还有步骤`;
  return kinds.length ? `从「${text}」和它周围看不出点了会改掉或定下什么` : `认不出「${text}」点了会做什么`;
}

const goesOn = (text: string): boolean => safeWordsOf(text).includes("next");
