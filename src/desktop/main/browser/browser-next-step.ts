import { agreesHere } from "../../../browser/user-only-statement.js";
import type { ClickTargetHint } from "./browser-click-guards.js";
import { confirmsSending, plainWords, shownBy } from "./browser-click-words.js";

const GO_ON = /^(?:(?:[保储儲暂暫]存|确认)?[并並且,，&\s]{0,2}(?:进入|继续)?(?:下一步|下一页|继续)(?!添加|新增|增加|上传|浏览|查看|阅读)|(?:save(?: (?:and|&))? )?(?:go to )?(?:the )?(?:next|continue|proceed)\b(?! (?:month|year|week|day|slide|image|adding|browsing|reading)))/iu;

/** The words of a button that leads to the next page of a form, else "". */
export function goOnWord(hint: ClickTargetHint): string {
  return shownBy(hint).map((text) => plainWords(text).replace(/^[^\p{L}]+|[^\p{L}\p{N}]+$/gu, ""))
    .find((text) => text.length <= 40 && GO_ON.test(text)) ?? "";
}

const HEADING = "heading: ";
const WINDOW = "window: ";
const OWN_COUNT = /(?<at>\d{1,2})\s*(?:[/／]|of)\s*(?<of>\d{1,2})/iu;
const DIGITS = "零一二三四五六七八九十";
/** Each finds the number of this step and the number of all steps. */
const COUNTS = [
  /第\s*(?<at>\d{1,2})\s*步\D{0,6}共\s*(?<of>\d{1,2})\s*步/u, /共\s*(?<of>\d{1,2})\s*步\D{0,8}第\s*(?<at>\d{1,2})\s*步/u,
  /步[骤驟]?\s*[:：]?\s*(?<at>\d{1,2})\s*[/／]\s*(?<of>\d{1,2})/u, /(?<at>\d{1,2})\s*[/／]\s*(?<of>\d{1,2})\s*步/u,
  /\b(?:step|page)\s*(?<at>\d{1,2})\s*(?:of|\/)\s*(?<of>\d{1,2})\b/iu, /\b(?<at>\d{1,2})\s*(?:of|\/)\s*(?<of>\d{1,2})\s*steps?\b/iu,
];
const SAYS_LAST = /^(?:(?:这|已|已经)是|[还只]差)?最后一步|^(?:this is the )?(?:last|final) step\b/iu;

/** Whether the page shows that no step follows this one. A list of steps may name its last one too. */
export function atLastStep({ steps = [], beside = "" }: Pick<ClickTargetHint, "steps" | "beside">): boolean {
  const near = [...beside.split("\n").filter((line) => !line.startsWith(WINDOW)),
    ...steps.filter((line) => line.startsWith(HEADING)).map((line) => line.slice(HEADING.length))];
  if (near.some((line) => line.length <= 24 && SAYS_LAST.test(plainWords(line)))) return true;
  return [...steps, ...near.filter((line) => line.length <= 60)].some((line) => {
    const text = plainWords(line).replace(/[一二三四五六七八九十]/gu, (digit) => String(DIGITS.indexOf(digit)));
    const count = COUNTS.map((pattern) => pattern.exec(text)?.groups).find(Boolean);
    return count !== undefined && Number(count.of) > 1 && Number(count.at) >= Number(count.of);
  });
}

const BINDS_ZH = "(?:同意|接受|授权|承诺|声明|提交|投递|送出|发送|寄出)";
const MEANS = new RegExp([
  `(?<!不)(?:即|就|则|将|会|视为|表示|代表|意味)[^，,]{0,20}${BINDS_ZH}`,
  "\\byou (?:also |hereby |are )?(?:agree|accept|consent|certify|confirm|acknowledge|authori[sz]e|declare|submit)",
  "\\b(?:will|to|means) (?:\\w+ )?(?:submit|send)\\b", "\\b(?:submits|sends)\\b",
].join("|"), "iu");
const THIS_BUTTON = /下一步|继续(?:操作|填写|使用|即|表示|将)|[此该本](?:按钮|操作)|下方按钮|\bby (?:continuing|proceeding|clicking (?:below|here|this))|\b(?:this|the) button\b/iu;

/** What the page says a click on this button means: that the user agrees, or that something is sent. */
export function meaningOf(hint: ClickTargetHint): string {
  const names = shownBy(hint).map((text) => plainWords(text).toLowerCase()).filter((text) => text.length > 1 && text.length <= 40);
  const next = goOnWord(hint) !== "";
  return (hint.beside ?? "").split(/[。；;！!？?\n]|\.(?=\s|$)/u).map((part) => plainWords(part)).find((said) =>
    MEANS.test(said) && (names.some((name) => said.toLowerCase().includes(name) && said.toLowerCase() !== name) ||
      (next && THIS_BUTTON.test(said)))) ?? "";
}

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
  const own = word ? shownBy(hint).map((text) => OWN_COUNT.exec(text)?.groups).find(Boolean) : undefined;
  return word && (atLastStep(hint) || (own && Number(own.of) > 1 && Number(own.at) >= Number(own.of)))
    ? `页面显示这已经是最后一步，点「${word}」可能直接送出申请，Agent 禁止点击；请让用户核对后自己点` : "";
}

/** What the page shows about its steps and says beside a button. Self-contained, runs in the page. */
export const STEP_SCRIPT = `
  const stepsOfPage = (doc, readBody) => { try {
    const found = [];
    const isShown = (el) => el.getClientRects().length > 0;
    const classOf = (el) => String(el.getAttribute('class') || '');
    const say = (at, of) => { if (of > 1 && at > 0) found.push('step ' + at + '/' + of); };
    const isMarked = (el) => [el, ...Array.from(el.querySelectorAll('*')).slice(0, 12)].some((item) =>
      item.getAttribute('aria-current') === 'step' || /(?:^|[-_\\s])(?:active|current|cur|on|process|doing|selected)(?:$|[-_\\s])/i.test(classOf(item)));
    for (const item of doc.querySelectorAll('[aria-current="step"]')) {
      const at = item.closest('li') || item;
      const all = Array.from(at.parentElement ? at.parentElement.children : []).filter((other) => other.tagName === at.tagName);
      if (isShown(at)) say(all.indexOf(at) + 1, all.length);
    }
    for (const box of Array.from(doc.querySelectorAll('[class*="step" i],[class*="wizard" i],[class*="progress" i],[id*="progress" i]')).slice(0, 60)) {
      const items = Array.from(box.children || []);
      // The parts of one step are of different kinds; the steps themselves are alike.
      const isStep = (item) => item.tagName === items[0].tagName &&
        (item.tagName === 'LI' || classOf(item).split(' ')[0] === classOf(items[0]).split(' ')[0]);
      if (items.length < 2 || items.length > 12 || !items.every(isStep) || !isShown(box) || box.querySelector('input,textarea,select')) continue;
      say(items.map(isMarked).lastIndexOf(true) + 1, items.length);
    }
    for (const bar of doc.querySelectorAll('[role="progressbar"]')) {
      const most = Number(bar.getAttribute('aria-valuemax'));
      if (isShown(bar) && most <= 20 && !bar.closest('[class*="upload" i]')) say(Number(bar.getAttribute('aria-valuenow')), most);
    }
    for (const head of Array.from(doc.querySelectorAll('h1,h2,h3')).slice(0, 12)) {
      if (isShown(head)) found.push('${HEADING}' + String(head.innerText || '').trim().slice(0, 60));
    }
    const lines = String(readBody() || '').split('\\n').map((line) => line.trim())
      .filter((line) => line.length > 1 && line.length <= 60 && /步|step|page/i.test(line));
    return [...found, ...lines].slice(0, 40);
  } catch (e) { return []; } };
  const wordsBeside = (el) => { try {
    const texts = [];
    const frame = el.closest('[role="dialog"],[role="alertdialog"],dialog,[aria-modal="true"],[class*="modal" i],[class*="dialog" i]');
    if (frame) texts.push('${WINDOW}' + String(frame.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 100));
    const add = (node, limit) => {
      const text = String(node && node.innerText || '').trim();
      if (text && text.length <= limit) texts.push(text);
    };
    for (let at = el, depth = 0; at && depth < 5 && at.tagName !== 'BODY'; at = at.parentElement, depth += 1) {
      if (at !== el) add(at, 400);
      add(at.previousElementSibling, 300); add(at.nextElementSibling, 300);
    }
    return [...new Set(texts)].join('\\n').slice(0, 1500);
  } catch (e) { return ''; } };
`;
