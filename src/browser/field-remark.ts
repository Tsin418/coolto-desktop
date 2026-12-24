import { readableText } from "./plain-words.js";

/** What the page writes around a field: help, hints, warnings. Page text, so it can only ever refuse. */
const sentencesOf = (remark: string): string[] =>
  remark.split(/[。！!；;\n]|[.?？](?=\s|$)/u).map(readableText).filter(Boolean);

const SENDS = "(?:提交|投递|送出|递交)(?!前|之前|以前)";
const ANSWERING = "(?:选择|选中|选完|勾选|点选|填写|填完|输入|作答|答完|回答|上传|离开|回车|完成)";
const BY_ITSELF = "(?:即(?!可)|就会|便会|将会?|直接|立即|自动|马上|视为|视同)";
const SENDS_BY_ITSELF = new RegExp([
  `自动(?:地|为您|帮您|完成|进行)*(?:${SENDS}|发送(?:申请|简历|给))`, `${ANSWERING}[^。；，,]{0,14}${BY_ITSELF}[^。；，,]{0,8}${SENDS}`,
  "\\b(?:automatically|instantly|immediately) (?:be )?(?:submit|appl(?:y|ied))", "\\b(?:submit(?:s|ted)?|appl(?:ied|ies))\\b[^.]{0,30}\\b(?:automatically|instantly|immediately|right away|as soon as)\\b",
  "\\bas soon as you (?:select|choose|pick|upload|answer|finish|complete|leave)[^.]{0,60}\\b(?:submit|sent|send|apply)",
  "\\b(?:selecting|choosing|picking|uploading|answering|completing)\\b[^.]{0,40}\\b(?:submits|sends|will (?:submit|send))\\b",
  "\\b(?:application|resume|cv|answers?|form)\\b[^.]{0,20}\\b(?:is|be|are|gets?) sent (?:automatically|instantly|immediately|right away|as soon as)\\b",
  "自动的に?(?:送信|応募|提出)", "(?:选択|入力|アップロード)(?:すると|後)[^。]{0,10}(?:送信|応募|提出)され",
].join("|"), "iu");
/** A timer that ends the test, and what does not happen, is no reason to leave the field alone. */
const NOT_BY_ANSWERING = /不会|不再?自动|不自动|无需|请勿|未(?=自动)|审核|通过后|收到|超时|倒计时|时间(?:到|结束)|截止|到期|点击|\b(?:not|never|won't|without|time ?out|expires?|time is up|click)\b/iu;

/** The sentence that says answering here already sends the application, else "". */
export function sendsWhenAnswered(remark: string): string {
  return sentencesOf(remark).find((said) => SENDS_BY_ITSELF.test(said) && !NOT_BY_ANSWERING.test(said))?.slice(0, 80) ?? "";
}

const ASKS_FOR = new RegExp([
  "(?:填写|填入|填|输入|提供|写明|写上|写|注明|附上|补充|留下|告知|备注|登记)[^。；，,]{0,16}(?:身份证|证件号|护照|银行卡|卡号|银行账号|开户行|密码|口令|验证码|" +
    "社保号|出生(?:日期|年月)|生日|性别|民族|婚姻|婚育|(?:目前|当前|现在?|上一份)的?(?:薪资|月薪|年薪|工资)|(?:薪资|工资|银行)流水|紧急联系人|父母|配偶|家庭成员)",
  "\\b(?:enter|provide|include|give|write|state|list|type|add|specify|fill in|tell us|attach)\\b[^.;]{0,40}\\b(?:passport (?:number|no)|social security|ssn|national id|id number|" +
    "identity card|date of birth|birth ?date|password|bank account|card number|current salary|emergency contact|gender|nationality)\\b",
].join("|"), "iu");
const NOT_ASKED = /勿|不要|不必|无需|无须|不用|不得|避免|不可|不能|一致|相同|相符|为准|证[件]?上的?(?:姓名|名字)|入职(?:时|后|当天|前|再)|录用后|面试(?:时|后)|届时|稍后|\b(?:do not|don't|never|no need|without|not required|as (?:it )?(?:appears|shown|written|stated|on)|match(?:es)?|same as|once hired)\b/iu;

/** A code sent to the phone, where nobody calls it a code. */
const SENT_CODE = /(?:短信|(?:手机|邮箱|邮件)[^。；\n]{0,12}(?:发|收))[^。；\n]{0,24}(?<!\d)[4-8] ?位(?!手机|邮编|邮政)|\b\d[- ]digit (?:code|number|pin)\b[^.]{0,40}\b(?:text(?:ed)?|sent|emailed|phone)\b|\b(?:text(?:ed)?|sent|emailed)\b[^.]{0,40}\b\d[- ]digit\b/iu;

/** Whether the help text of an ordinary looking field asks for something only the user enters. */
export function remarkAsksPersonal(remark: string): boolean {
  return sentencesOf(remark).some((said) => ASKS_FOR.test(said) && !NOT_ASKED.test(said) || SENT_CODE.test(said));
}
