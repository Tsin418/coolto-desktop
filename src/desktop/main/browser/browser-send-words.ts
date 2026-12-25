/**
 * What buttons that send say. Page text is untrusted: a match only ever refuses a click, and none
 * of these is ever a reason to allow one. Read after `plainWords`.
 */

/** Verbs of other languages stand as whole words; the scripts without spaces are looked for anywhere. */
const ELSEWHERE = "(?<!\\p{L})(?:abschicken|absenden|versenden|übermitteln|einreichen|senden|bewerben|bewerbung (?:ab|ein)\\p{L}*|envoyer|soumettre|postuler|candidater|transmettre" +
  "|enviar|postular(?:me|se)?|solicitar|aplicar|inscribirme|submeter|candidatar(?:-me|-se)?|invia(?:re)?|candidati|solliciteren|solliciteer|verstuur|versturen|verzend(?:en)?|indienen" +
  "|aplikuj|wyślij|başvur|gönder|skicka|ansök|ansøg|lamar|kirim|отправить|откликнуться|подать|ứng tuyển|nộp)(?!\\p{L})" +
  "|応募|送信|エントリー(?!シート|一覧)|申し?込|提出する|지원하기|입사 ?지원|제출|보내기|전송|접수하기|สมัคร|ส่งใบ|تقديم|إرسال";
export const SUBMIT_TEXT_PATTERN =
  new RegExp(`(提交|投递|申请|应聘|应征|发送|传送|发布|送出|递交|\\b(?:submit|send|apply|post|deliver)\\b|${ELSEWHERE})`, "iu");
/** "已投递", "HR 发布的职位", "最新发布": what was done before, by the user or by the company. */
const PAST = /已(?:投递|申请|提交|发送|发布|报名)(?=$|[的职岗简公]|列表|记录)|(?:最新|最近|近期|刚刚)发布(?=$|[的职岗]|时间)|发布(?:的(?=.{0,6}(?:职位|岗位|招聘))|时间|日期)/giu;
/** Whether the words that send speak only of the past, in a short name. */
export function sendsOnlyInThePast(text: string): boolean {
  return text.length <= 24 && SUBMIT_TEXT_PATTERN.test(text) && !SUBMIT_TEXT_PATTERN.test(text.replace(PAST, " "));
}
/** The names a developer gave a button that sends, such as "btnSubmit" or "submit_form". */
export const SUBMIT_NAME_PATTERN = /(?:^|[^a-zA-Z])(?:[sS]ubmit|[tT]ijiao|[tT]oudi|[fF]asong|[dD]a[zZ]haohu)(?![a-z])|[a-z0-9](?:Submit|Tijiao|Toudi|Fasong)(?![a-z])/u;
export const SUBMIT_CLASS_PATTERN = /(?:^|\s)(?:js-)?(?:(?:btn|button)-(?:submit|apply|send|deliver|start-?chat)|(?:submit|apply|send|deliver|start-?chat)-(?:btn|button))(?=\s|$)/iu;

const APPLICATION = "(?: (?:an?|my|your|the|this))?(?: job)? application";
/**
 * Last steps that never say "submit". Judged only on what a button shows: a list entry such as
 * "已完成学业" is an answer and sends nothing.
 */
export const FINAL_BUTTON_PATTERN = new RegExp(
  "((?<!已|未)完成|报名|交卷|寄出|确认无误|\\b(?:finish|finali[sz]e|complete|enrol+|register|sign up|i'?m interested|confirm (?:and|application|my|your|details))\\b" +
  `|\\b(?:lodge|hand (?:it )?in|turn (?:it |this )?in|transmit|i'?m done|all done)\\b|\\b(?:place|file|make)${APPLICATION}\\b|内容で(?:登录|确定))`, "iu");
export const FINAL_COMMAND_PATTERN =
  /^(?:(?:我要|立即|马上|确认|确定|去)?(?:完成|报名|交卷|寄出)|确认无误|finish|complete|finali[sz]e|enrol+|register|sign up|i'?m interested|hand (?:it )?in|turn it in|lodge)[!！。.→>›»\s]*$/iu;

/** The whole text of something that sends, also where the page calls it an answer. */
export const SEND_COMMAND_PATTERN = new RegExp("^\\s*(?:" + [
  "(?:确认|确定|立即|马上|一键|我要|保存并)?(?:提交|投递|申请|应聘|应征|发送|传送|发布|送出|递交)(?:申请|简历|职位|岗位)?",
  "(?:确认|确定|立即|马上|现在就|一键|我要|保存并)(?:提交|投递|发送|送出|申请)(?!过|了|的|中).{0,10}",
  "(?:confirm (?:and )?)?(?:submit|send|apply|post|deliver)(?: (?:now|(?:(?:my|your|the) )?(?:application|resume|cv)))?",
  "(?:submit|send) (?:it|now|(?:my|your|the|this) (?:application|resume|cv)\\b.{0,20})",
].join("|") + ")\\s*[!！。.→>›»]*\\s*$", "iu");

const AT_ONCE = "(?:确认|确定|立即|马上|现在|直接|一键|批量|快速|极速|闪电|海|秒|快|速|闪|去|我要|就|点击)";
/** Slang and formal words of one short button: "海投", "秒投", "呈交". */
const SHORT_SEND_PATTERN = new RegExp(`^(?:${AT_ONCE}+投(?:了|吧|一下|他|它|ta|这个|这家|出)?|投(?:了|吧|它|他|ta|一个|一下)|` +
  `${AT_ONCE}{0,2}(?:发出|寄出|呈交|呈递|上交|送交|送审|交付|上报)(?:申请|简历|材料)?|提出)[!！。.→>›»\\s]*$`, "iu");
/** Gives up an application, a resume or the account. */
const GIVE_UP_PATTERN = new RegExp([
  "^(?:确认|永久|立即)?(?:注销|删除|关闭)(?:我的|该|此)?(?:账号|账户|帐号|帐户)", "^(?:确认|一键)?清空(?:全部|所有|我的)?(?:简历|资料|数据|信息|内容)?$",
  "^(?:撤回|撤销|取消|放弃)(?:我的|该|此|本次|这份|这次)?(?:申请|投递|报名|应聘)", "^(?:delete|close|deactivate|remove) (?:my |your |this )?(?:account|profile)$",
  "^withdraw(?: (?:my |your |this |the )?(?:application|candidacy))?$",
].join("|"), "iu");
const REMOVES_PATTERN = /^(?:删除|移除)(?:我的|该|此|这份|全部|所有)?(?:简历|附件|经历|记录|文件|证书|照片)?$|^(?:delete|remove)(?: (?:my|your|this|the|all))?(?: (?:resume|cv|file|entry|application))?$/iu;

const withoutMarks = (text: string): string => text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

/** A short command that sends or gives something up, else "". */
export function shortCommand(texts: readonly string[]): string {
  return texts.map(withoutMarks).find((text) => SHORT_SEND_PATTERN.test(text) || GIVE_UP_PATTERN.test(text)) ?? "";
}

/** The text of an entry of a list that does something instead of answering. */
export function isCommandEntry(text: string): boolean {
  const said = withoutMarks(text);
  return SEND_COMMAND_PATTERN.test(said) || SHORT_SEND_PATTERN.test(said) || GIVE_UP_PATTERN.test(said) || REMOVES_PATTERN.test(said);
}
