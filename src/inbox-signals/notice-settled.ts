/**
 * Whether the words around a changed interview say that it is settled. "可能改到", "我想改到" and
 * "没有改到" name a new time as well, and saving it means missing the interview.
 */
/** "提前到场" moves nothing. */
const EARLY = "提前(?:到|至)(?!场|达|岗|位|店|司|公司|现场|会)";
/** "请按调整后的时间参加" asks for nothing. */
const MOVE = `(?:(?:改(?!善|进)|调整|变更|推迟|推后|延期|延后|顺延|挪|移到)(?!后|前|通知)|${EARLY})`;
const MOVE_EN = "\\b(?:mov(?:e|ed|ing)|re-?schedul\\w+|postpon\\w+|push(?:ed)?|chang(?:e|ed)|shift(?:ed)?|bring|brought)\\b";
/** "We would like to inform you that your interview has been moved" is news. */
const NEAR_EN = "(?:(?!\\b(?:inform|know|confirm|advise|notify|tell)\\b)[^.,;\\n]){0,50}?";
const near = (length: number): string => `[^，,。；;！!？?\\n]{0,${length}}?`;

const WISHED = new RegExp([
  `(?:想|希望|打算|有意|(?<!原)(?<!原[定来有先])(?<!原来的)计划|拟(?!面)|建议|可能|也许|或许|大概|预计|暂定|暂时|争取|考虑(?!到)|或将|或会|有望|尽量|初步|正在|能否)${near(40)}${MOVE}|可以?${MOVE}`,
  `(?:帮我|给我|麻烦|劳烦|烦请|我(?:想|要|需要|希望))${near(40)}${MOVE}`,
  `\\b(?:may|might|could|would|shall|should|can (?:we|you)|hop(?:e|ing)|like|want|trying|plan(?:s|ning)?|propos\\w+|suggest\\w*|asked|request(?:ed|ing)?|possibly|perhaps|maybe|tentativ\\w+|considering)\\b${NEAR_EN}${MOVE_EN}`,
].join("|"), "iu");
const ASKED_FOR = new RegExp(`(?:申请|请求|发起|提出)了?${near(40)}${MOVE}|(?:改期|${MOVE})(?:的)?(?:申请|请求)`, "u");
const GRANTED = /已(?:经)?(?:通过|同意|批准|为[您你]|帮[您你]|成功|改|调|变|(?:由|从)原?\s*[\d周本下今明]|(?:将|把)[^，,。；;\n]{0,30}(?:改|调|变|推迟|延|提前))|审核通过|同意了?[您你]|成功(?:改|调整|变更)/u;
const REFUSED = new RegExp([
  `(?:没有?|未(?!来)|不再|不会|不用|不必|无需|不需要?|不能|无法|不可(?!抗)|不予|不作|不做|并未|并非|不同意|拒绝)${near(30)}(?:${MOVE}|通过|获批)`,
  "被(?:拒绝|驳回)|驳回|误传|有误|误会|写错|打错",
  "面试不变|面试时间(?:仍|保持|维持)?不变|[您你]的(?:面试)?(?:时间|安排)?(?:仍|保持|维持)?不变|(?:\\d{1,2}:\\d{2}|\\d\\s*[点时分日号])\\s*(?:仍|保持|维持)?不变",
  "按(?:照)?原(?:定|来的?|先|有)?(?:的)?(?:面试)?(?:时间|计划|安排|日程)|照常|照旧|如期|恢复(?:为|到|至)?原",
  "(?:仍|还是|依旧|依然|维持)(?:然)?(?:为|是|按|在|定于|安排在)?\\s*(?:原(?:定|来)?(?:的)?(?:时间|计划|安排)|\\d{1,2}\\s*(?:[月日点:/.]|号(?!楼|会|厅|门|院)))",
  `(?:\\b(?:not|never|cannot|unable)\\b|n't\\b)${NEAR_EN}${MOVE_EN}|\\bno changes? to (?:your|the) (?:interview|time)`,
  "\\bunable to accommodate\\b|\\bas originally (?:planned|scheduled)\\b|\\b(?:remain|stay|keep|stick)\\w*\\b[^.,;\\n]{0,30}\\b(?:original|as (?:planned|scheduled)|on \\w+ \\d|at \\d)",
].join("|"), "iu");
const OPEN = new RegExp([
  "[您你]看(?!到|见|过|一|下|好|清)|方便(?:吗|么|嘛|的话|与否)|(?:可以|行|好|可行|合适|ok)(?:吗|么|嘛|否)|(?:可以|行|好|成|ok)不(?=\\s*(?:$|[，,。？?！!~\\n]))|(?:不行|不可以|可以|行|ok|冲突|没空|不合适)的话|怎么样|如何(?=\\s*(?:$|[，,。？?！!~\\n]))|行不行|可不可以|可否|是否(?:可以|可行|方便|同意|接受|合适)|不方便(?:的话|就|请|可)",
  "回复[^，,。；;\\n]{0,8}(?:同意|不同意|接受|拒绝)|(?:接受|同意)(?:或者?|\\/|、)(?:拒绝|不同意)|是否接受",
  "(?:待|等|需要?|须)[^，,。；;\\n]{0,8}(?:确认|审核|审批|批准|同意)(?:后|之后|再|方可|才|$)|待[您你]?(?:对方|面试官|HR)?(?:确认|处理|审核|审批|批准|同意|接受)|审核中|另行确认|正在(?:审核|处理|协调|确认|沟通)|尽快(?:处理|答复|给[您你])",
  "最终[^，,。；;\\n]{0,8}(?:以|等)|以(?:系统|后续|最终|正式|电话)[^，,。；;\\n]{0,8}为准",
  "\\b(?:does|would|will|is) (?:that|this|it|the new time)\\b[^.\\n]{0,30}\\b(?:work|suit|ok(?:ay)?|possible|convenient)\\b|\\blet (?:me|us) know (?:if|whether) (?:that|this|it|the new|you(?:'re| are| can| could)\\b(?!['’]t|not| not| no longer))",
  "\\baccept or decline\\b|\\bpropos(?:ed?|al|ing)\\b|\\bpending\\b|\\bsubject to\\b|\\bawaiting\\b|\\bto be confirmed\\b",
].join("|"), "iu");
const IF = /如(?!下|期|约|上|此)|若|倘|万一|\b(?:if|should you|unless|in case)\b/iu;
/** The link or the room can stay while the time changes. */
const OTHER_STAYS = /\b(?:location|link|place|address|format|panel|interviewers?|details|else)\b/iu;

/** `text`: the words of the mail itself, simplified, without those on how to reschedule. */
export function isSettled(text: string): boolean {
  if (OPEN.test(text)) return false;
  if (ASKED_FOR.test(text) && !GRANTED.test(text)) return false;
  // "如需改期可联系我们" offers help, whatever has been settled.
  return !text.split(/[，,。；;！!？?\n]|\.(?=\s|$)/u).some((clause, index, all) =>
    (WISHED.test(clause) || REFUSED.test(clause)) && !IF.test(clause) && !IF.test(all[index - 1] ?? "") && !OTHER_STAYS.test(clause));
}

const MAYBE_CANCELED = new RegExp([
  `(?:可能|或许|也许|考虑|计划|打算|拟|申请|请求|想要?|希望|是否|要不要|能否|可否|可不可以)${near(12)}取消|取消${near(20)}(?:申请|请求|吗|么|嘛)`,
  `\\b(?:may|might|could|would like|do you|want|wish|asked|request(?:ed)?|considering|thinking)\\b${NEAR_EN}\\bcancel`,
].join("|"), "iu");

/** Whether a cancellation has happened: "可能要取消" and "申请取消" have not. */
export function isCanceledForSure(text: string): boolean {
  return !MAYBE_CANCELED.test(text) || /已(?:经)?(?:按[^，,。\n]{0,10})?(?:为[您你]|帮[您你]|成功|被)?取消|取消(?:申请)?已(?:通过|同意|批准|生效)/u.test(text);
}

/** An interview that is off for now: its time is no appointment, and there is no other one yet. */
const CALLED_OFF = new RegExp([
  "(?:面试|初试|复试|[一二三四终]面)[^，,。；;\\n]{0,10}(?:暂缓|暂停|搁置|中止|先不|不(?:办|进行|举行)|不(?:用|必|需要?)(?:来(?!公司|现场|我司|办公)|参加|进行)|无法(?:进行|举行|安排)|来不了)",
  "(?:不用|不必|无需|不需要?)(?:再)?(?:来|参加)[^，,。；;\\n]{0,24}(?:面试|[一二三四终]面)|无法(?:参加)?面试",
  "(?:谢绝|拒绝|撤回|撤销|收回)[^，,。；;\\n]{0,24}面试|另约|再约|重新约|改不了|面试官[^，,。；;\\n]{0,8}(?:没有?时间|没空|有事|出差|请假|冲突|来不了|不在)",
  "取消(?:的)?(?:申请|请求)|已(?:经|被)?取消|(?:取消成功|成功取消)|^\\W*cancell?ed\\b|\\b(?:has|have|had|was|were|been|is|are) cancell?ed\\b",
  "\\bon hold\\b|\\bput off\\b|\\bunavailable on\\b|\\bno longer (?:available|able|works?)\\b|\\b(?:declined|withdrawn|withdrew)\\b",
].join("|"), "iu");

export function isCalledOff(text: string): boolean {
  return text.split(/[，,。；;！!？?\n]|\.(?=\s|$)/u).some((clause, index, all) =>
    CALLED_OFF.test(clause) && !IF.test(clause) && !IF.test(all[index - 1] ?? ""));
}

/** Times beside an interview that can move as well: "AI面试截止时间由…延长到…", "面试结果推迟三天公布". */
const OTHER_SUBJECT = /截止|结果|反馈|成绩|名单|入职|报到|到岗|开放|提交|公布|宣讲|答疑|调试|设备测试|彩排|流程|体检|背调|合同|报名|会议室|\b(?:deadline|results?|decision|feedback|start date|onboarding|questionnaire|submission|due date|assignment|offer letter)\b/iu;
/** "上一位候选人的面试推迟一小时" is no news for the user. */
const OF_OTHERS = /(?:上一|前一|前面|另一|其他|别的|同事)[^，,。；;\n]{0,10}(?:面试|候选人)|\bprevious (?:interview|candidate)\b/iu;

const TALK = /面试(?!官|者)|笔试|测评|初试|复试|面谈|[一二三四五初终群单]面/gu;
/** What may stand between the interview and its time: "面试时间已由", but not "面试签到时间由". */
const ITS_TIME = new RegExp("^(?:的|了|[您你]好|当[天日]|时间|日期|场次|安排|日程|开始|通知|提醒|有变|变动|" +
  "(?:更改|更新|修改|调整|变更|推迟|推后|延期|延后|顺延|提前|改期|改约|改|调|挪|移|推|定|订)[到为至成在于后前]?|" +
  "已经?|现在?|将|需要?|要|会|得|也|都|统一|临时|整体|再次|成功|因[^，,。\\d]{0,16}|被|[为帮给]?(?:[您你]|我们|我司|咱们)|由[^，,。\\d]{0,12}从|" +
  "由|从|为|是|于|在|把|新|原(?:计划|安排|来|先|本)?|[\\s:：,，()（）【】~-])*$", "u");

/** The words of a clause in front of a time or an amount: whether something else than the interview of the user moves. */
export function movesOther(clause: string): boolean {
  if (OTHER_SUBJECT.test(clause) || OF_OTHERS.test(clause)) return true;
  const talk = [...clause.matchAll(TALK)].at(-1);
  return talk !== undefined && (/模拟$/u.test(clause.slice(0, talk.index)) || !ITS_TIME.test(clause.slice(talk.index + talk[0].length)));
}

const SECOND_THOUGHTS = new RegExp([
  "换|改(?!善)|调整|推迟|提前(?!\\d*[^，,]{0,6}(?:到|进|登录|入会|准备|分钟))|不行|不了|不方便|没空|没有?时间|有事|有课|冲突|出差|请假|来不及|不面|不用来|先不|关闭|暂停|取消|撤回|发错",
  "再(?:约|确认|通知|定|说|看|沟通)|等[等一下我]|稍等|(?:能|可)不(?:能|可以)|可以吗|行吗|\\d\\s*点?\\s*(?:行|可以)",
  "\\b(?:another|instead|conflict|hold on|wait|can(?:'t|not)|won't|unable|unavailable|re-?schedul\\w+|cancel\\w*|change|postpone\\w*|sorry)\\b",
].join("|"), "iu");

/** Whether a later message of the same chat opens the time again: "那天有事，能换一天吗". `text`: without how-to words. */
export function isReopened(text: string): boolean {
  return text.split(/[，,。；;！!？?\n]|\.(?=\s|$)/u).some((clause, index, all) =>
    SECOND_THOUGHTS.test(clause) && !IF.test(clause) && !IF.test(all[index - 1] ?? ""));
}
