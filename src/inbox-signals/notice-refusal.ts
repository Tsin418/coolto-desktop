/** Whether a sentence of a notice turns the user down, and not what may happen to anybody later on. */

const REJECTED = new RegExp([
  "遗憾.{0,40}(?:[未没无]|不[能再予合匹符]|差距|[招已]满|停止|关闭|其他(?:候选|人选))|[未没]能(?:够)?(?:进入|通过|入选)|(?:未|没有|没)通过(?:本次|此次|我司|我们的|简历|初|面试|笔试|测评|筛选|评估|审核|，|$)|(?:经历|背景|岗位|职位|需求|要求).{0,12}(?:暂不|不太?)(?:匹配|合适|符合)|不予录用|(?:不再|不会|终止|停止)(?:继续)?(?:推进|安排)[^，,]{0,6}(?:流程|面试|申请)|匹配度[^，,]{0,6}差距",
  "[您你][^，,]{0,10}(?:暂时?)?(?:不太?|未能?)(?:符合|匹配|满足)[^，,]{0,10}(?:岗位|职位|要求|需求)",
  "\\bunfortunately\\b.{0,120}\\b(?:not|unable|cannot|other candidates|closed|filled)\\b|\\bregret to inform\\b|\\bnot (?:be )?(?:mov(?:e|ing)|proceed(?:ing)?) (?:forward|ahead|with)\\b",
  "\\b(?:decided|chosen|elected|opted) (?:not to|to not)\\b|\\bdecided to (?:move|go) (?:(?:forward|ahead) )?(?:with (?:(?:an)?other|some(?:one|body))|in (?:a different|another) direction)\\b|\\bdecision (?:not to|to not) (?:continue|proceed|progress|move|take)\\b",
  "\\b(?:with|pursue|pursuing|selected|chosen|chose) (?:an)?other (?:candidates?|applicants?)\\b|\\b(?:pursue|selected|chosen|chose|(?:forward|ahead|proceed\\w*|go) with) (?:candidates?|applicants?) (?:whose|who|with|that)\\b|\\bmade an offer to (?:an)?other\\b",
  "\\b(?:your application\\b.{0,60}|you (?:have |were )?(?:not )?(?:been )?)(?:unsuccessful|not (?:been )?(?:successful|selected|shortlisted))\\b|\\byour application (?:has not|hasn['’]t|was not|wasn['’]t) (?:been )?(?:successful|selected)\\b|\\bnot (?:be )?invit(?:e|ing) you (?:to|for) (?:an? )?(?:interview|next)",
  "\\byou (?:have not|haven['’]t|were not|weren['’]t) (?:been )?(?:selected|shortlisted|chosen)\\b|\\byou (?:will not|won['’]t) be (?:progressing|proceeding|advancing|moving (?:forward|on|ahead)|going (?:forward|through))\\b",
  "\\b(?:not (?:be )?(?:able to |going to )?|unable to |cannot |can['’]t |won['’]t (?:be )?)(?:mov(?:e|ing)|tak(?:e|ing)|progress(?:ing)?|advanc(?:e|ing)|carry(?:ing)?) (?:with )?(?:you|your (?:application|candidacy|profile|cv|resume))\\b",
  "\\b(?:do not|don['’]t|did not|didn['’]t) (?:feel|think|believe) .{0,40}\\b(?:match|fit)\\b",
].join("|"), "iu");
/** Said of one job or of one step as well: beside an invitation it is not what the notice is about. */
const LOOSE = new RegExp([
  "\\b(?:won['’]t|will not|not) be (?:moving forward|proceeding)\\b|\\bwon['’]t (?:move forward|proceed|progress)\\b",
  "\\b(?:unable|cannot|not (?:be )?(?:able|in a position)) (?:to )?offer you\\b|\\b(?:not|won['’]t) be (?:offering|extending) you\\b|\\b(?:position|role|vacancy) has (?:now |already |since )?been filled\\b",
].join("|"), "iu");
const INVITES = new RegExp([
  "\\binvit(?:e|ing) you (?:to|for) (?:\\S+ ){0,6}?(?:interview|call|chat|assessment|test|round|conversation|meeting|stage)\\b|\\b(?:like|love|happy|pleased|delighted) to (?:meet|interview|speak (?:to|with)|talk to) you\\b",
  "\\bplease (?:complete|take|finish) (?:\\S+ ){0,6}?(?:assessment|test|challenge|exercise)\\b|\\byour (?:\\S+ ){0,3}?interview (?:\\S+ ){0,8}?is (?:on|at|scheduled|confirmed)\\b",
].join("|"), "iu");

/** "暂不考虑录用您", but not "未录用者不另行通知", a rule for everybody. */
export const NOT_HIRED = /(?<!视为|视作|即|即为|表示|代表)(?:未|没有?|无法|不能|不予|不会|不再|不拟|暂不|不考虑|难以)(?:能够?|被|予以?|以|获得?|得到|考虑|打算|继续|最终|正式|再|给予|我司|我们|公司|对[您你])*(?:录用|录取|聘用)(?=[您你为了，,。！!；;\s]|担任|$)/u;
/** Nothing is decided yet. */
const UNDECIDED = /[尚还仍](?:未|没)/u;
/** "很遗憾没能联系上您" is about a call. */
const MISSED_CALL = /联系[不]?[上到]|接通|致电|回电|打电话|\b(?:reach you|call|voicemail)\b/iu;
/** "如两周内未收到通知，则视为未通过", "please assume it was unsuccessful", "open until the position has been filled". */
const NOT_YET = new RegExp([
  "(?:[未没]|没有)(?:能)?通过[^，,]{0,6}[的者](?!通知|消息|结果)|(?:视为|视作|视同|即为|默认|表示|代表|意味着).{0,8}[未没不]|(?:如|若)[^，,]{0,16}(?:未|没有?)(?:收到|接到|获得|得到|联系|回复|通知)",
  "\\b(?:assum\\w+|presum\\w+|consider(?:ed)?|treat(?:ed)?|deem(?:ed)?|take it that|means?|may|might|could|would|only)\\b[^,;]{0,80}\\b(?:unsuccessful|not (?:been )?(?:successful|selected|shortlisted|chosen))\\b",
  "\\b(?:unless|otherwise|or else)\\b|\\bwithout (?:proof|evidence|it|them|this|that|these|those|an?|the|any|your (?!application|candidacy))\\b",
  "\\b(?:until|once|when(?:ever)?|as soon as|after|before|by the time|in cases? where)\\b[^,;]{0,60}\\bhas (?:now |already |since )?been filled\\b",
  "\\b(?:won['’]t|will not|not) (?:be )?(?:mov\\w+|proceed\\w*|progress\\w*|tak\\w+)\\b[^,;]{0,40}\\b(?:without|until|before|(?:any|late|incomplete)? ?applications|candidates|applicants|anyone|those)\\b",
].join("|"), "iu");
/** "Unfortunately we cannot reply to everybody": it is the answer that does not come. */
const NO_ANSWER = /(?:无法|不能|未能|难以|不便)[^，,]{0,8}(?:逐一|一一|逐个|每[一位个]|单独)[^，,]{0,12}(?:回复|答复|通知|反馈|联系)|\b(?:not|unable|cannot|can['’]t)\b(?:(?!\b(?:offer|proceed\w*|mov\w+|progress\w*|tak\w+|select\w*|unable|not|and)\b)[^.;]){0,50}\b(?:repl(?:y|ies)|respond|responses?|feedback|contact|get back|answers?|write|acknowledge)\b/giu;

/** `sentences`: those that state something. */
export function isRefused(sentences: readonly string[]): boolean {
  const invites = sentences.some((sentence) => INVITES.test(sentence));
  return sentences.some((sentence) => {
    if (NOT_HIRED.test(sentence) && !UNDECIDED.test(sentence)) return true;
    const said = sentence.replace(NO_ANSWER, "");
    return (REJECTED.test(said) || !invites && LOOSE.test(said)) && !MISSED_CALL.test(said) && !NOT_YET.test(said);
  });
}
