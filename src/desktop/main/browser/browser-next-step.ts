import { agreesHere } from "../../../browser/user-only-statement.js";
import type { ButtonPlace, ClickTargetHint } from "./browser-click-target.js";
import { isArrowOnly } from "./browser-arrow-icon.js";
import { confirmsSending, plainWords, shownBy } from "./browser-click-words.js";
import { goOnWord, turnsSomethingElse } from "./browser-go-on-words.js";
import { isFormPart } from "./browser-safe-words.js";
import { HEADING, NEAR, WINDOW } from "./browser-step-script.js";

const OWN_COUNT = /(?<at>\d{1,2})\s*(?:[/／]|of)\s*(?<of>\d{1,2})/iu;
const DIGITS = "零一二三四五六七八九十";
/** Each finds the number of this step and the number of all steps. */
const STEP_COUNTS = [
  /第\s*(?<at>\d{1,2})\s*步\D{0,6}共\s*(?<of>\d{1,2})\s*步/u, /共\s*(?<of>\d{1,2})\s*步\D{0,8}第\s*(?<at>\d{1,2})\s*步/u,
  /步[骤驟]?\s*[:：]?\s*(?<at>\d{1,2})\s*[/／]\s*(?<of>\d{1,2})/u, /(?<at>\d{1,2})\s*[/／]\s*(?<of>\d{1,2})\s*步/u,
  /\bstep\s*(?<at>\d{1,2})\s*(?:of|\/)\s*(?<of>\d{1,2})(?!\d)/iu, /\b(?<at>\d{1,2})\s*(?:of|\/)\s*(?<of>\d{1,2})\s*steps?\b/iu,
];
const PAGE_COUNTS = [
  /\bpage\s*(?<at>\d{1,2})\s*(?:of|\/)\s*(?<of>\d{1,2})\b/iu, /第\s*(?<at>\d{1,2})\s*页\D{0,6}共\s*(?<of>\d{1,2})\s*页/u,
  /(?<at>\d{1,2})\s*[/／]\s*(?<of>\d{1,2})\s*页/u,
];
/** "1/4 个人信息" stands on the first of four parts. Files are counted like that as well. */
const PART_COUNT = /^(?<at>\d{1,2})\s*[/／]\s*(?<of>\d{1,2})\s+(?<name>\p{L}.{2,24})$/u;
const COUNTS_FILES = /附件|文件|照片|图片|证[书件照]|作品|简历|材料|\b(?:files?|photos?|images?|documents?|uploads?|resumes?|attachments?)\b/iu;
const BAR = /^(?<kind>step|bar) (?<at>\d+)\/(?<of>\d+)(?<names>(?: > [^>]*)*)$/u;
/** Names of what comes once the form is sent, also what the company does then. */
const AFTERWARDS = /完成|成功|结果|已(?:提交|投递)|评估|审核|测评|复试|体检|背调|反馈|等待|通知|\b(?:done|completed?|finish(?:ed)?|success|submitted|confirmation|thanks?|thank you|received|assessment|decision|results?)\b/iu;
/** What the company does after the form. No step before it on the same bar is one of the form either. */
const HIRING = /筛选|笔试|面试|[初复终一二三技]面|录用|录取|入职|\b(?:screening|interviews?|offer|hired|onboarding)\b/iu;
const DONE = /已(?:经)?完成|\b(?:completed?|done|finished)\b/iu;
const SAYS_LAST = /^(?:(?:这|已|已经)是|[还只]差)?最后一步|^(?:this is the )?(?:last|final) step\b/iu;

interface Count { at: number; of: number; isBar?: boolean }

function countIn(line: string, patterns: readonly RegExp[]): Count | undefined {
  const bar = BAR.exec(line)?.groups;
  if (bar) {
    const names = bar.names!.split(" > ").slice(1).map(plainWords);
    const outcomes = names.some((name) => HIRING.test(name)) ? names.length : names.filter((name) => AFTERWARDS.test(name)).length;
    return Number(bar.of) > 1 ? { at: Number(bar.at), of: Number(bar.of) - outcomes, isBar: true } : undefined;
  }
  const text = plainWords(line).replace(/[一二三四五六七八九十]/gu, (digit) => String(DIGITS.indexOf(digit)));
  const count = patterns.map((pattern) => pattern.exec(text)?.groups).find(Boolean);
  if (!count || Number(count.of) < 2) return undefined;
  // "2 of 3 steps completed" stands on the third.
  return { at: Number(count.at) + (DONE.test(text) ? 1 : 0), of: Number(count.of) };
}

/** The counts of the page. A document shown on it has pages too; those of the form stand beside its button. */
function countsOf(steps: readonly string[]): Array<Count & { line: string }> {
  const all = steps.flatMap((line) => {
    const count = countIn(line.replace(HEADING, "").replace(NEAR, ""), line.startsWith(NEAR) || line.startsWith(HEADING)
      ? [...STEP_COUNTS, ...PAGE_COUNTS] : STEP_COUNTS);
    return count ? [{ ...count, line }] : [];
  });
  const parts = steps.flatMap((line) => {
    const count = PART_COUNT.exec(plainWords(line))?.groups;
    return count && isFormPart(count.name!) && !COUNTS_FILES.test(count.name!) ? [{ at: Number(count.at), of: Number(count.of), line }] : [];
  });
  // Several of them count what is filled in each part.
  if (parts.length === 1 && parts[0]!.at > 0) all.push(parts[0]!);
  // Some pages read out every step as "step 4 of 5" and call one of them the current one.
  const current = all.filter(({ line, isBar }) => !isBar && /\bcurrent\b|当前|正在/iu.test(line));
  return current.length ? [...all.filter(({ isBar }) => isBar), ...current] : all;
}

/** Whether the page shows that no step follows this one. A list of steps may name its last one too. */
export function atLastStep({ steps = [], beside = "" }: Pick<ClickTargetHint, "steps" | "beside">): boolean {
  const near = [...beside.split("\n").filter((line) => !line.startsWith(WINDOW)),
    ...steps.filter((line) => line.startsWith(HEADING)).map((line) => line.slice(HEADING.length))];
  if (near.some((line) => line.length <= 24 && SAYS_LAST.test(plainWords(line)))) return true;
  const besides = beside.split("\n").filter((line) => line.length <= 60 && !line.startsWith(WINDOW)).map((line) => NEAR + line);
  return countsOf([...steps, ...besides]).some(({ at, of }) => at >= of);
}

/** Whether the page shows that another step follows. Counts that do not fit together show nothing. */
export function moreStepsFollow(hint: Pick<ClickTargetHint, "steps" | "beside">): boolean {
  if (atLastStep(hint)) return false;
  // "共 3 步：第 1 步…；第 2 步…" describes all of them on every page.
  const counts = countsOf(hint.steps ?? []).filter(({ line }) => !line.startsWith("bar ") &&
    (line.match(/第\s*[\d一二三四五六七八九十]+\s*步|\bstep\s*\d/giu)?.length ?? 0) < 2);
  const written = counts.filter(({ isBar }) => !isBar);
  // "步骤 1/3" and "步骤 2/3" at once are parts of one page.
  return counts.length > 0 && !written.some(({ at, of }) => written.some((other) => other.of === of && other.at !== at));
}

const BINDS_ZH = "(?:同意|接受|授权|承诺|声明|提交|投递|送出|发送|寄出)";
const MEANS = new RegExp([
  `(?<!不)(?:即|就|则|将|会|视为|表示|代表|意味)[^，,]{0,20}${BINDS_ZH}`,
  "\\byou (?:also |hereby |are )?(?:agree|accept|consent|certify|confirm|acknowledge|authori[sz]e|declare|submit)",
  "\\b(?:will|to|means) (?:\\w+ )?(?:submit|send)\\b", "\\b(?:submits|sends)\\b",
].join("|"), "iu");
const THIS_BUTTON = /下一步|继续(?:操作|填写|使用|即|表示|将)|[此该本](?:按钮|操作)|下方按钮|\bby (?:continuing|proceeding|clicking (?:below|here|this))|\b(?:this|the) button\b/iu;

/** A Latin name counts as a word of its own, also as "proceeding": the "on" of a ticked box is inside "application". */
function mentions(said: string, name: string): boolean {
  if (!/^[\x20-\x7e]+$/u.test(name)) return said.includes(name);
  const word = name.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const forms = /^[a-z]{4,}$/u.test(name) ? `${word.replace(/e$/u, "")}(?:e|es|ed|s|ing)?` : word;
  return new RegExp(`(?<![a-z0-9])${forms}(?![a-z0-9])`, "u").test(said);
}

/** What the page says a click on this button means: that the user agrees, or that something is sent. */
export function meaningOf(hint: ClickTargetHint): string {
  const names = shownBy(hint).map((text) => plainWords(text).toLowerCase()).filter((text) => text.length > 1 && text.length <= 40);
  const next = goOnWord(hint) !== "";
  return (hint.beside ?? "").split(/[。；;！!？?\n]|\.(?=\s|$)/u).map((part) => plainWords(part)).find((said) =>
    MEANS.test(said) && (names.some((name) => mentions(said.toLowerCase(), name) && said.toLowerCase() !== name) ||
      (next && THIS_BUTTON.test(said)))) ?? "";
}

/** A heading over answers that are only shown once more. */
export const ASKS_TO_CHECK = /核对|预览|(?:检查|确认)[^。]{0,8}(?:信息|申请|简历|资料|填写)|\b(?:review|check|verify|confirm) (?:your|the|my)\b|\bapplication summary\b/iu;

/** Whether the page is a form that is being filled in. What could not be read is taken for one. */
function isForm({ around, steps = [] }: ClickTargetHint): boolean {
  if (!around || around.afterForm) return true;
  return around.typed + around.chosen > 0 || around.gone || around.turns === "options" ||
    steps.some((line) => line.startsWith(HEADING) && ASKS_TO_CHECK.test(plainWords(line)));
}

/** What a button that goes on may do. `last` and `unsure` are the user's: such a click can send the form. */
export function whereItLeads(hint: ClickTargetHint): "more" | "last" | "unsure" | "elsewhere" {
  const word = goOnWord(hint);
  if (!word || turnsSomethingElse(hint, word)) return "elsewhere";
  const own = shownBy(hint).map((text) => OWN_COUNT.exec(text)?.groups).find((count) => count && Number(count.of) > 1);
  if (atLastStep(hint) || (own && Number(own.at) >= Number(own.of))) return "last";
  // A bare drawing says too little to be pressed for the user, also where more steps follow.
  if ((own || moreStepsFollow(hint)) && !isArrowOnly(hint)) return "more";
  return isForm(hint) ? "unsure" : "elsewhere";
}

export const PLACES: Record<ButtonPlace, string> = {
  top: "（在页面顶部）", middle: "（在页面中间）", bottom: "（在页面底部）", window: "（在弹出的窗口里）",
};

/** Why the Agent may not go on here, else "". */
export function whyNotGoOn(hint: ClickTargetHint): string {
  const lines = (hint.beside ?? "").split("\n");
  const titles = lines.filter((line) => line.startsWith(WINDOW)).join(" ");
  const agreed = shownBy(hint).find((text) => agreesHere(text, titles, lines));
  if (agreed) return `「${agreed}」是在同意协议或声明，只能由用户本人点；请告诉用户在哪里，再继续其余内容`;
  const meaning = meaningOf(hint);
  if (meaning) return `页面写明点这个按钮意味着「${meaning.slice(0, 60)}」（页面数据），Agent 禁止点击；请让用户自己点`;
  const word = goOnWord(hint);
  const sends = word && confirmsSending(hint.question ?? "");
  if (sends) return `这个按钮回答的是「${sends}」，点了就会送出，Agent 禁止点击；请让用户自己点`;
  const place = hint.place ? PLACES[hint.place] : "";
  switch (whereItLeads(hint)) {
    case "last": return `页面显示这已经是最后一步，点「${word}」可能直接送出申请，Agent 禁止点击；请让用户核对后自己点${place}`;
    case "unsure": return `页面没有写明后面还有步骤，点「${word}」可能直接送出申请，Agent 禁止点击；` +
      `请告诉用户原因，让用户核对后自己点「${word}」${place}，不要换别的方式去点`;
    default: return "";
  }
}
