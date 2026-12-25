import type { ClickTargetHint, PressEvidence } from "./browser-click-target.js";
import { plainWords, shownBy } from "./browser-click-words.js";
import { KEEPS_A_DRAFT } from "./browser-safe-here.js";
import { bareWords, safeWordsOf, type SafeWords } from "./browser-safe-words.js";
import { WINDOW } from "./browser-step-script.js";

/**
 * What the page itself says a press does. Whatever a button is called, a page that writes "保存后将对所有
 * 企业公开" or "点击即投递" beside it has told that the press is the user's.
 */

/** Verbs of a press. The last one before the consequence tells which button is meant. */
const PRESSES: ReadonlyArray<[SafeWords | "any" | "choose" | "cancel" | "other", string]> = [
  ["any", "(?<![地要重起终优缺观热站])点[击按开选]?(?!赞|评|名)|轻[触点]|单击|按下|轻敲"], ["choose", "(?<![精候自优海])选[择中定取]?(?!项)|勾选?|挑选?|切换|设[置为]"],
  ["save", "保存|存草稿|暂存|修改|更改|改动|变更|更新|编辑"], ["edit", "添加|新增|增加|编辑|修改|完善|补充"],
  ["look", "展开|收起|查看|阅读|浏览|打开|搜索|筛选"], ["turn", "[下上][一]?[页张个步]|翻到?|换一?[批个]|滑动|[左右]滑"],
  ["ok", "确[定认]|完成"], ["leave", "关闭|返回|离开|退出"], ["cancel", "取消|跳过"], ["file", "上传|附上"],
  ["other", "收藏|提交|投递|申请|发送|登录|登陆|注册|继续|下一步|同意|开始"],
];
const PRESSES_EN: typeof PRESSES = [
  ["any", "click(?:ing)?(?: on)?|tap(?:ping)?(?: on)?|press(?:ing)?"], ["choose", "select(?:ing)?|choos(?:e|ing)|pick(?:ing)?|switch(?:ing)?"],
  ["save", "sav(?:e|es|ed|ing)|changes?|edits?|updates?"], ["edit", "add(?:ing)?|edit(?:ing)?"],
  ["look", "view(?:ing)?|open(?:ing)?|expand(?:ing)?|show(?:ing)?|read(?:ing)?|search(?:ing)?"], ["turn", "next|swip(?:e|ing)"],
  ["ok", "ok|confirm(?:ing)?|done"], ["leave", "clos(?:e|ing)|back|leav(?:e|ing)"], ["cancel", "cancel(?:l?ing)?|skip(?:ping)?"], ["file", "upload(?:ing)?|attach(?:ing)?"],
  ["other", "bookmark(?:ing)?|submit(?:ting|ted)?|apply(?:ing)?|continu(?:e|ing)|proceed(?:ing)?|sign(?:ing)? (?:in|up)|register(?:ing)?|log(?:ging)? in|check(?:ing)?|agree"],
];
/** Verbs that may speak of a press of this kind. */
const SPEAKS_OF: Partial<Record<SafeWords, readonly string[]>> = {
  leave: ["leave"], look: ["look"], name: ["look"], state: ["look"], turn: ["turn"], save: ["save"], edit: ["edit"], ok: ["ok", "choose"], file: ["file", "choose"],
};
const CHOSEN = ["choice", "answer", "entry", "pick", "day", "field"];

const LEADS_TO = /(?<!立)即(?![可使时日刻便])|就(?![业职读近])|则|将(?!来)|(?<![机社协晚年宣讲])会(?![议员计展场])|(?<!最)后(?![端台续勤期的])|视[为同]|等[同于]|表示|代表|意味着?|默认|自动(?!化)|(?<!最)[，,](?=不[可能得]|无法)|(?<=\b(?:once|when|after|if|as soon as)\b[^,]{1,40}),|\b(?:will|can(?:not|'t)?|may|means?|you(?:'re| are)?|automatically|instantly|immediately|to)\b/giu;
const WHO = "(?:企业|公司|猎头|招聘(?:者|方|官|经理|团队)|雇主|hr|所有人|对方|[他别]人|其他(?:候选人|用户|求职者)|员工|同事|好友|面试官|联系人|推荐人|证明人)";
const OTHERS = "(?:recruiters?|employers?|compan(?:y|ies)|(?:hiring )?(?:managers?|teams?)|everyone|others|hr)";
const DOES = new RegExp([
  "(?:投递|投出|发送|送出|寄出|递交|提交|报名)(?![前后过的]|记录|进度|页|表|列表|箱|时)", "(?:完成|自动|立即|直接)申请(?!表|人)", "打招呼",
  `(?:发送?|推[送荐]|展示|公开|开放|释放|同步|转[发交]?|分享|共享|提供)[^，,]{0,6}(?:给|到|至|向)[^，,]{0,8}${WHO}`, `(?:告[知诉]|通知|提醒|联系|抄送)[^，,]{0,8}${WHO}`,
  `(?:向|对|给)[^，,]{0,10}${WHO}[^，,]{0,10}(?:公开|开放|展示|可见|推荐|发|表示|推送|显示)`, `${WHO}[^，,]{0,6}(?:看[到见]|收到|查看|联系|获取|可见)`,
  "公开(?!课|赛|发表)|可见|授权|感兴趣|同意|接受|放弃|拒绝|承诺|预约|预定|签署|签约|续费|扣[费除]|消耗|购买|支付|撤[回销]|释放|人才库",
  "\\b(?:publish|submit|send|sent|shar|notif|tell|forward|withdraw|declin|accept|authori[sz]|consent|agree|book|reserv|charg|renew|subscrib|appl(?=y|ies)|messag|contact|sync|releas)(?:e|y|ies|ied|es|ed|s|d|ing)?\\b(?! (?:the |these |your |all )?(?:filters?|changes|sort))",
  "\\b(?:visible|public|discoverable|go(?:es)? live)\\b", `(?<=\\b${OTHERS} (?:will|can|may) (?:be able to )?)(?:see|view|find|receive|contact|message)\\b`,
  // What cannot be taken back is not a harmless choice.
  "(?:不[可能得]|无法)(?:再(?:次)?)?(?:进行)?(?:修改|更改|撤[回销]|取消|变更|重选|反悔)", "\\b(?:cannot|can't|can not) be (?:changed|undone|edited|reversed|modified)\\b|\\b(?:is|are) final\\b", "\\byou (?:like|are interested)\\b",
].join("|"), "giu");
const SEEN_BY_OTHERS = new RegExp(`${WHO}[^，,]{0,6}(?:看[到见]|收到|知道|可见)|\\b${OTHERS} (?:will|can|may) (?:see|know|be told)\\b`, "giu");
/** What only becomes possible, or does not happen: "保存后可继续投递", "不会发送给企业". */
const NOT_BY_ITSELF = new RegExp(`(?:可以?|能够?|不会?|不对外|无法|没有|未|重新|再次?|随时|方可|才能?|请|前往|需要?|继续|最后|然后|随[^，,]{0,8}|\\b(?:not|never|later|before|(?<!${OTHERS} )(?:can|may))(?: be)?)\\s*$`, "iu");
/** In between, the page speaks of looking first, or of another press. */
const ELSEWHERE = /(?!^)[，,]|查看|了解|浏览|点击|\b(?:view|see|read|learn|click|tap|with your application)\b/iu;
/** What "点击" is said of without naming a button. */
const THIS_ONE = /^(?:此处|这里|卡片|岗位|职位|选项|任[意一何].*|本窗口|该?按钮|一下|an? .*|the .*|any .*|here|below|it|this.*|card|job|role)?$/iu;

/**
 * What a press may do by the words of the page: show, open, sort, keep, read out of a file. As with the buttons,
 * only what is known counts, for a page can put the rest in any words.
 */
const HARMLESS = new RegExp([
  "^(?:[，,、\\s]|系统|我们|页面|平台|网页|您|你|的|所有|全部|已填写?的?|内容|信息|列表|结果|职位|将|会|即|就|便|则|自动|直接|立即|智能|为|帮|给|仍|还|也|方|才|都|再|逐步|按[^，,]{1,8})*(?:" +
    "(?:可以?|能够?)(?![见被])|随(?:本次)?(?:申请|投递)|不会|不影响|不代表|无需|请|点击|随时|重新|继续|查看|看到|浏览|阅读|显示|展示(?![^，,]{0,4}给)|展开|收起|打开|弹出|进入|跳转|前往|返回|回到|加载|刷新|搜索|筛选|匹配|排序|排列|切换|翻|预览|下载|" +
    "保存|存[入为]草稿|解析|识别|读取|提取|填[写入充]?|添加|新增|编辑|修改|更改|调整|完善|补充|选择|更新(?:列表|结果|页面|职位)|(?<=(?:列表|结果|职位)[^，,]{0,6})更新|关闭|隐藏|\\d+ ?[天小][^，,]{0,3}有效)",
  "^(?:[\\s,]|(?:it|this|we|the (?:page|list|system|results?|text)|will|to|you|your (?:progress|answers?|changes?|draft)|be|is|are|automatically|then|still|a job title|the (?:document|job|role|card))\\b)*(?:" +
    "(?:can|may)\\b(?! be (?:seen|viewed|found))|(?:view|see|open|show|display|load|expand|collapse|read|learn|search|filter|sort|match|refresh|go|return|take|edit|change|add|select|choose|continue|save|keep|parse|fill|preview|download|browse|find)(?:s|e?d|ing|n)?\\b|not\\b|never\\b|kept\\b|shown\\b|apply (?:your |the )?filters?\\b)",
].join("|"), "iu");
/** Words right after the press that say what follows it. */
const FOLLOWS = /(?<!立)即(?![可使时日刻便])|就(?![业职读近])|则|将(?!来)|(?<![机社协晚年宣讲不])会(?![议员计展场])|(?<!最)后(?![端台续勤期的])|视[为同]|等[同于]|表示|代表|意味着?|默认|[=＝→，,]|\b(?:will|means?|counts? as|automatically)\b/iu;
const WHEN_EN = /^\s*(?:(?:by|once|when(?:ever)?|after|if|as soon as|upon)\b[^,]{0,12}?\s)?$/iu;
/** The verb after "Opening a role". */
const THEN_EN = /\b(?:will|may|can|[a-z]+(?<!s)s)\b/iu;

const oneOf = (list: typeof PRESSES): string => list.map(([, words]) => words).join("|");
const PRESS = new RegExp(`(?:${oneOf(PRESSES)})|\\b(?:${oneOf(PRESSES_EN)})\\b`, "giu");
const kindsOfPress = (word: string): string[] => [...PRESSES, ...PRESSES_EN].filter(([, words]) => new RegExp(`^(?:${words})$`, "iu").test(word)).map(([kind]) => kind);
const QUOTED = /[“”"「」『』《》'‘’【】]/gu;
/** The name of a button or a page: "可在“我的投递”中查看" sends nothing. */
const NAMED = /[“"「『《][^“”"「」『』《》]*[”"」』》]/gu;

/** Whether the words before the consequence speak of pressing this one. */
function meansThis(before: string, names: readonly string[], kinds: readonly string[]): boolean {
  const said = before.replace(QUOTED, "").toLowerCase();
  const presses = [...said.matchAll(PRESS)];
  const last = presses.at(-1);
  if (!last) return false;
  const [from, word] = [last.index, last[0]];
  // "点击“下一张”": the name can hold a verb itself.
  if (names.some((name) => { const at = said.lastIndexOf(name); return at >= 0 && at + name.length >= from + word.length; })) return true;
  const isOwn = kindsOfPress(word).some((kind) => kinds.includes(kind));
  if (!kindsOfPress(word).includes("any")) return isOwn;
  return kinds.length > 0 && THIS_ONE.test(said.slice(from + word.length).trim()) && !(kinds.every((kind) => ["look", "any"].includes(kind)) && /按钮|\b(?:button|below)\b/u.test(said));
}

/** What the sentence says follows this press: "保存后…", "一经保存，…", "Opening a role …". Else null. */
function saidToFollow(sentence: string, names: readonly string[], kinds: readonly string[]): string | null {
  const said = sentence.replace(QUOTED, " ");
  for (const found of said.matchAll(PRESS)) {
    const rest = said.slice(found.index + found[0].length);
    const before = said.slice(0, found.index);
    if (/^[a-z]/iu.test(found[0])) {
      const isClause = /[a-z]/iu.test(before);
      if (!WHEN_EN.test(before) || !isClause && !/ing\b/iu.test(found[0])) continue;
      const end = isClause ? rest.indexOf(",") : THEN_EN.exec(rest)?.index ?? -1;
      if (end >= 0 && meansThis(said.slice(0, found.index + found[0].length + end), names, kinds)) return rest.slice(isClause ? end + 1 : end);
      continue;
    }
    const lead = /一[经旦][^，,]{0,4}$/u.test(before) ? /^/u.exec(rest) : FOLLOWS.exec(rest);
    if (!lead || lead.index > 10 || /[，,]/u.test(lead[0]) && !/(?:一[经旦]|如果?|若|只要)[^，,]{0,6}$/u.test(before)) continue;
    if (meansThis(said.slice(0, found.index + found[0].length + lead.index), names, kinds)) return rest.slice(lead.index + lead[0].length);
  }
  return null;
}

/** Whether the sentence says what happens after this press, and that is the user's to decide. */
function consequence(sentence: string, names: readonly string[], kinds: readonly string[]): boolean {
  const effects = [...sentence.replace(NAMED, (name) => "_".repeat(name.length)).matchAll(DOES)].filter((found) => !NOT_BY_ITSELF.test(sentence.slice(0, found.index)));
  return effects.some((effect) => [...sentence.matchAll(LEADS_TO)].some((lead) => {
    const end = lead.index + lead[0].length;
    if (end > effect.index || ELSEWHERE.test(sentence.slice(end, effect.index).trim())) return false;
    // "Select a role to apply" tells what for, "tap a role to apply instantly" what happens.
    if (/^to$/iu.test(lead[0]) && !/\b(?:click|tap|press)/iu.test(sentence.slice(0, lead.index)) && !/\b(?:instantly|immediately|now)\b/iu.test(sentence)) return false;
    return meansThis(sentence.slice(0, lead.index), names, kinds);
  }));
}

/** Whether it states an effect and names no button at all: beside "保存", "以下信息对所有招聘者可见" speaks of what is saved. */
function statesEffect(sentence: string, kinds: readonly string[], isChange: boolean): boolean {
  const areOwn = [...sentence.matchAll(PRESS)].map(([word]) => kindsOfPress(word).some((kind) => kind !== "any" && kinds.includes(kind)));
  if (isChange ? areOwn.includes(false) : !areOwn.includes(true)) return false;
  const effects = isChange ? DOES : SEEN_BY_OTHERS;
  return [...sentence.replace(NAMED, "").matchAll(effects)].some((found) => !NOT_BY_ITSELF.test(sentence.slice(0, found.index)));
}

/** The words of the page that say a press here sends, tells others or binds the user, else "". */
export function pressMeans(hint: ClickTargetHint, evidence: PressEvidence, isAskedInForm: boolean): string {
  const shown = shownBy(hint);
  const names = shown.map((text) => bareWords(plainWords(text)).toLowerCase()).filter((text) => text.length > 1 && text.length <= 40);
  const isChosen = CHOSEN.includes(evidence.part);
  const words = shown.flatMap(safeWordsOf);
  const kinds = [...new Set([
    ...words.flatMap((kind) => SPEAKS_OF[kind] ?? []), ...(isChosen || ["tab", "filter", "card"].includes(evidence.part) ? ["choose", "any"] : []),
    ...(["tab", "fold", "card"].includes(evidence.part) ? ["look"] : []), ...(evidence.part === "page" ? ["turn"] : []),
  ])];
  // A way out means something only where the page names it.
  if (kinds.length && !words.some((kind) => ["leave", "no", "refuse"].includes(kind))) kinds.push("any");
  // Beside other questions, "勾选即表示同意" speaks of a tick somewhere in the form.
  const lines = isChosen && isAskedInForm ? [evidence.asked, evidence.over, evidence.title] : [hint.beside, evidence.over, evidence.title, evidence.asked, evidence.near];
  // Beside the questions of a form such a sentence speaks of the whole form.
  const isChange = words.some((kind) => ["save", "edit"].includes(kind)) && !shown.some((text) => KEEPS_A_DRAFT.test(text));
  const isTheirs = (said: string): boolean => {
    if (!isAskedInForm && (isChange || words.includes("look")) && statesEffect(said, kinds, isChange)) return true;
    const follows = saidToFollow(said, names, kinds);
    return follows !== null && follows.trim().length > 1 && !HARMLESS.test(follows) || consequence(said, names, kinds);
  };
  return lines.join("\n").replaceAll(WINDOW, "").split(/[。；;！!？?\n]|\.(?=\s|$)/u).map((part) => plainWords(part))
    .find((said) => said.length <= 200 && !shown.includes(said) && isTheirs(said)) ?? "";
}
