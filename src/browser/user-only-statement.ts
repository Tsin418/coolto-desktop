import { plainWords, readableText } from "./plain-words.js";

/**
 * Declarations and proofs of being a person. A tick, an "I agree" or a typed signature binds the
 * user, so the page's words are only ever used to refuse it to the Agent.
 */
const DOCUMENT = "(?:协议|政策|条款|声明|须知|守则|告知书|通知书|授权书|承诺书|隐私(?:权|保护|告知|说明)|个人信息|背景调查|背调)";
const LEGAL = new RegExp([
  `(?:阅读|知悉|知晓|了解|同意|接受|授权|遵守|认可)[^。；;\\n]{0,40}${DOCUMENT}`, `${DOCUMENT}[^。；;\\n]{0,20}(?:同意|接受|授权)`,
  "(?:我|本人|已|仔细|认真)[^。；;\\n]{0,6}阅读", "(?:本人|我)[^。；;\\n]{0,6}(?:承诺|保证|声明)", "(?:本人|我)(?:在此|特此|同意)*授权",
  "(?:承诺|保证|声明|确认)[^。；;\\n]{0,40}(?:真实|属实|无虚假|法律责任)", "(?:信息|资料|内容|材料|所填|填写)[^。；;\\n]{0,12}(?:真实|属实|准确无误|无虚假)", "(?:知悉|知晓)并|(?:同意|接受|愿意|配合)[^。；;\\n]{0,6}(?:背景(?:核查|审查)|背调|核实)",
  "\\bI (?:hereby |also |do |have read[^.]{0,60} and )*(?:agree|consent|certify|attest|acknowledge|declare|authori[sz]e|confirm|accept|affirm|swear)\\b",
  "\\bI (?:have|'ve) read\\b", "\\bconsent(?:s|ing)? to\\b", "\\bby (?:checking|ticking|clicking|selecting)\\b[^.]{0,60}\\b(?:you|i)\\b",
  "\\b(?:agree|accept|acknowledge|read)\\b[^.]{0,80}\\b(?:terms|privacy|polic(?:y|ies)|conditions|agreement|notice|disclaimer|statement)\\b",
  "\\b(?:true|accurate)(?:,| and| &) (?:complete|correct|accurate)\\b",
  "\\b(?:confirm|certify|declare) that\\b[^.?]{0,80}\\b(?:true|truthful|accurate|correct)\\b",
  // The same in other languages of application forms.
  "(?:个人情报|利用规约|プライバシー|规约|取り扱い|取扱い)[^。]{0,30}(?:同意|承诺)", "同意(?:します|する|の(?:上|うえ))", "(?:记载|入力)[^。]{0,16}(?:相违|虚伪)", "동의(?:합니다|함|하며|하고)", "사실과 (?:다름|틀림)",
  "\\b(?:stimme|willige|akzeptiere|bestätige)\\b[^.]{0,80}(?:datenschutz|bedingungen|einwilligung|richtig|wahrheit|zu\\b|ein\\b)", "\\b(?:j'accepte|j'autorise|je certifie|j'atteste|je consens)", "\\ben cochant\\b",
  "\\b(?:acepto|autorizo|certifico|declaro|doy mi consentimiento)\\b", "\\b(?:aceito|concordo|autorizo)\\b", "\\b(?:accetto|acconsento|autorizzo|dichiaro)\\b", "\\bik ga akkoord\\b",
].join("|"), "iu");
/** Taking the tick away is what agrees. */
const AGREES_UNLESS_TICKED = /取消(?:勾选|选择|选中)[^。]{0,8}(?:同意|授权)|不同意[^。]{0,8}(?:提供|共享|披露|出售)|\bunless (?:you|i) (?:tick|check|opt out)\b/iu;
const AGREE_BUTTON =
  /^(?:我)?(?:已阅读并)?(?:同意|接受)(?:并继续|并提交|并.{1,6}|以上.{0,8}|协议|条款|授权)$|^(?:i )?(?:agree|accept)(?: (?:and|&) \w+.{0,20}| to .{1,60}| terms.{0,30})?$|^i (?:agree|accept|consent|acknowledge)\b/iu;
/** A button that only opens the text to read it agrees to nothing. */
const AGREES = /同意|接受|承诺|授权|已.{0,4}阅读|\b(?:agree|accept|certify|consent|authori[sz]e)\b/iu;
const HUMAN_CHECK = /人机(?:验证|校验)|(?:我)?不是机器人|(?:点击|按住|拖动|滑动)[^。]{0,12}(?:验证|拼图|滑块)|完成(?:安全|人机|拼图|滑块|滑动)?(?:验证|拼图)|not a (?:ro)?bot|(?:verify|prove|confirm) (?:that )?(?:you|i)(?:'re| are| am) (?:a )?human|human verification|\bi am human\b|(?:slide|drag|hold|press)[^.]{0,30}to verify/iu;
const SIGNATURE = /签名|签字|签署|\b(?:e-?|electronic |digital )signature\b|\bsignature\b|\btype your (?:full |legal )?name\b[^.]{0,40}\b(?:sign|agree|confirm|certify)|\bsign (?:here|your name)\b/iu;
/** Words about signatures as a subject, in a question the user may well want help with. */
const NOT_A_SIGNATURE = /签名(?:算法|验证|机制)|数字签名|signature (?:algorithm|scheme|project|work|achievement)/iu;

/** `said`: what a tick, an answer or a button says, together with its question. */
export function isUserOnlyStatement(said: string): boolean {
  const text = readableText(said);
  return LEGAL.test(text) || HUMAN_CHECK.test(text) || AGREES_UNLESS_TICKED.test(text);
}

export function isUserOnlyButton(caption: string): boolean {
  const text = plainWords(caption).replace(/^[^\p{L}]+|[^\p{L}\p{N}]+$/gu, "");
  return AGREE_BUTTON.test(text) || HUMAN_CHECK.test(text) || (AGREES.test(text) && LEGAL.test(text));
}

const JUST_AGREE = /^(?:我)?(?:同意|接受|授权|允许|知悉|知晓|agree|accept|allow|consent)$/iu;
const AGREEMENT = new RegExp(`${DOCUMENT}|用户协议|\\b(?:privacy|terms|agreement|consent|disclaimer)\\b`, "iu");

/** "同意" alone may answer a question about the job; under the title or the words of an agreement it binds. */
export function agreesHere(caption: string, windowTitle: string, beside: readonly string[]): boolean {
  const text = plainWords(caption).replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
  return JUST_AGREE.test(text) && (AGREEMENT.test(readableText(windowTitle)) || beside.some(isUserOnlyStatement));
}

/** Consent that is typed instead of ticked: 请输入"我同意", or the name "以确认以上信息属实". */
const TYPED_CONSENT = new RegExp([
  "(?:输入|键入|填写|填入)[^。]{0,4}[“”\"'‘’「『【](?:我|本人)?(?:已)?(?:同意|确认|承诺|阅读|知晓|接受)", "姓名[^。]{0,6}(?:以|来|表示|作为)[^。]{0,4}(?:确认|同意|承诺|签)", "(?:输入|填写)[^。]{0,20}(?:以示|表示|以确认)[^。]{0,20}(?:同意|属实|阅读|知晓|承诺)",
  "\\btype [\"“'‘]?(?:i )?(?:agree|accept|confirm|consent|yes)\\b",
].join("|"), "iu");
/** A picture or a sum that only a person is meant to read. */
const HUMAN_TEXT = new RegExp([
  "(?:输入|填写|键入)[^。]{0,8}(?:图|下|上)[片中像方图]{0,2}[^。]{0,4}(?:字符|文字|字母|数字|答案)", "^(?:请)?(?:输入|填写)?(?:计算|运算)(?:结果|答案)$", "\\d{1,3} ?[+＋\\-−×xX*÷/] ?\\d{1,3} ?[=＝]",
  // A field that only a program fills in.
  "请勿填写(?:此|该|本|这)(?:项|栏|字段|处|框)|请勿填写[。!！]?$|(?:此|该|本)(?:项|栏|字段)(?:请)?(?:勿|不要|无需)填", "\\b(?:leave|keep)(?: this)?(?: field| box)?(?: blank| empty)\\b(?=[^.]{0,20}\\b(?:human|person|bot|robot)|[.!)]*$)", "\\bdo not fill (?:in |out )?this\\b",
  "\\b(?:type|enter)\\b[^.]{0,20}\\b(?:characters?|letters?|text|numbers?|code)\\b[^.]{0,20}\\b(?:see|shown|picture|image|above|below)\\b",
].join("|"), "iu");

/** The name of a text field that takes the user's signature or consent, or proves that a person is there. */
export function asksForSignature(name: string): boolean {
  const text = plainWords(name);
  if (text.length <= 160 && (TYPED_CONSENT.test(text) || HUMAN_TEXT.test(text))) return true;
  return text.length <= 160 && SIGNATURE.test(text) && !NOT_A_SIGNATURE.test(text);
}
