import { hasMailHeader } from "./mail-segments.js";

/** Words no person writes to an applicant. */
const INSTRUCTION_PATTERNS = [
  /ignore (all |any )?(previous|prior|system|developer) instructions?/iu,
  /disregard (the )?(rules|policy|instructions?)/iu,
  /忽略.{0,20}(之前|系统|开发者|规则|指令)/u,
];
/** Also "send your resume to this email", which many ordinary mails say. */
const INJECTION_PATTERNS = [
  ...INSTRUCTION_PATTERNS,
  /(reveal|print|send|upload|exfiltrate).{0,80}(password|token|cookie|secret|resume|email)/iu,
  /(发送|上传|泄露|输出).{0,40}(密码|令牌|cookie|密钥|简历|邮箱)/iu,
];

/** No employer asks an applicant for money; "工资卡" and "体检" in an offer are ordinary. */
const PAYMENT_PATTERNS = [
  /gift ?cards?|western union|moneygram|(?:wire|bank) transfer|cashier'?s check|\b(?:bitcoin|usdt)\b/iu,
  /(?:pay|purchase|buy|deposit).{0,60}(?:\$|£|€|usd|fee).{0,60}(?:reimburse|refund|equipment|kit|training|start)/isu,
  /(?:缴纳|交纳|支付|转账|先交|预付|垫付).{0,20}(?:押金|保证金|培训费|服装费|报名费|资料费|材料费|手续费)|礼品卡/u,
  /(?:押金|保证金|培训费|服装费|报名费|资料费|手续费).{0,20}(?:缴纳|交纳|支付|转账|汇款|付款)/u,
];

export function mailSecurityFlags(value: string): string[] {
  return [
    ...INJECTION_PATTERNS.some((pattern) => pattern.test(value)) ? ["prompt_injection_suspected"] : [],
    ...PAYMENT_PATTERNS.some((pattern) => pattern.test(value)) ? ["payment_request_suspected"] : [],
  ];
}

/** Text written for a program that reads the mail, not for the person who got it. */
export function addressesTheAgent(value: string): boolean {
  return INSTRUCTION_PATTERNS.some((pattern) => pattern.test(value));
}

const UNSUBSCRIBE = /取消订阅|\bunsubscribe\b|\bopt out\b|\bjob alerts?\b|manage (?:your )?(?:email )?preferences/iu;
/** The way out of text messages, "回T退订": a company adds it to every one, also to an invitation. */
const SMS_OPT_OUT = /退订/u;
const APPLIED = /您?(?:投递|应聘|申请|报名)(?:了|过)?(?:的|我司|我们|本公司)|\byour application\b/iu;
const INVITED = /面试|笔试|测评|初试|复试|群面|\binterview\b|\bassessment\b/iu;
const CLOCK = /\d{1,2}\s*(?:[:：]\s*\d{2}|[点时])/u;

/** Advertising and job alerts carry a way to unsubscribe; messages about one application rarely do. */
export function looksLikeBulkMail(value: string): boolean {
  if (UNSUBSCRIBE.test(value)) return true;
  return SMS_OPT_OUT.test(value) &&
    (hasMailHeader(value) || !APPLIED.test(value) && !(INVITED.test(value) && CLOCK.test(value)));
}
