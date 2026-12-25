/** The words that tell an old time from a new one, matched right before or after a time. */
const BEFORE_OPEN = "[\\s:：,，(（]*$";
export const OLD_BEFORE = new RegExp("(?:原(?:定|计划|安排|本|来|先)?(?:的)?(?:面试|笔试)?(?:时间|日期)?(?:为|是|于|在)?" +
  "|之前(?:约定|约好|定|通知|安排)(?:的)?(?:面试|笔试)?(?:时间|日期)?(?:为|是)?" +
  "|\\boriginally(?:\\s+(?:scheduled|planned|arranged|set|booked))?(?:\\s+(?:for|on|at))?|\\bpreviously(?:\\s+scheduled)?(?:\\s+(?:for|on|at))?" +
  "|\\b(?:original|previous|old)\\s+(?:interview\\s+)?(?:date|time|slot)(?:\\s+(?:of|was))?|\\binstead of|\\bwas(?:\\s+(?:on|at))?" +
  "|\\b(?:reschedule|postpone)\\s+(?:your|the|our)(?=\\s*$)|\\b(?:re-?schedul\\w*|postpon\\w*)\\s+(?:your|the|our)\\s+(?:[\\w-]+\\s+){0,3}?(?:interview|call)\\s+(?:(?:scheduled|planned)\\s+(?:for|on|at)|on|of|at))" +
  BEFORE_OPEN, "iu");
/** "由 14:00 改到": only with the change that follows; "从 14:00 开始" moves nothing. */
export const FROM_BEFORE = new RegExp(`(?:由|从|\\bfrom)${BEFORE_OPEN}`, "iu");
export const FROM_AFTER = /^[^。.;；\n]{0,8}?(?:改|调|变更|提前|推迟|延|挪|移)|^[\s,()（）]*;to\b/u;
export const NEW_BEFORE = new RegExp("(?:新(?:的)?(?:面试|笔试)?(?:时间|日期)(?:为|是|定于|定在)?" +
  "|现(?:在)?(?:面试|笔试)?(?:时间|日期)?(?:改|定|调整|安排)?(?:为|到|至|于|在|是)?" +
  "|(?:改|更改|修改|调整|变更|调|挪|移|提前|推迟|推后|延期|延后|顺延|改期|改约)(?:时间)?(?:为|到|至|成|在)" +
  "|\\b(?:moved|rescheduled|postponed|changed|shifted|pushed(?:\\s+back)?|brought forward)(?:\\s+(?!from\\b)\\w+){0,3}?\\s+(?:to|for)" +
  "|;to|\\bnew\\s+(?:interview\\s+)?(?:date|time|slot)(?:\\s+is)?" +
  "|\\bwill (?:now|instead) (?:be|take place)(?:\\s+(?:on|at))?|\\bis now(?:\\s+(?:on|at|scheduled for))?)" +
  BEFORE_OPEN, "iu");
/** "需要推迟12月28日14:00的面试": the change stands before the time it moves. */
export const PUT_OFF_BEFORE = /(?:推迟|延期|改期|重新安排)(?:一下)?(?:您|你)?(?:原定)?(?:在|于)?\s*$/u;
export const ITS_INTERVIEW = /^[日号]?\s*的(?:[一二三四初终]面|面试|笔试|测评)/u;
/** Read after all other sides: "改期：12月29日" names the new time, "改期：12月28日的面试改到" does not. */
export const NEW_LABEL = /改期(?:为)?[:：]\s*$/u;
/** The new time is still to come, so the one that is written is the old one. */
export const LATER = /(?:时间[^，。,\n]{0,6}(?:另行通知|待定|另约|稍后)|(?:稍后|另行)(?:再)?(?:通知|约定?)(?:您|你)?(?:新的?)?时间)|\bnew (?:time|date)\b[^.\n]{0,20}\b(?:follow|later|soon)\b|\bfollow up with (?:a )?new\b/iu;
export const PUT_OFF = /改期|推迟|延期|重新安排|\bre-?schedul|\bpostpon/iu;
/** "12月28日14:00的面试改到…", "Your interview on Dec 28 has been moved". */
export const OLD_AFTER = new RegExp("^[日号]?[\\s)）]*(?:(?:的)?(?:[一二三四初终]面|面试|笔试|测评|那场|这场)+(?:时间)?[，,]?(?:因[^，。,]{0,16}[，,]?)?" +
  "(?:现|需要?|要|将|已经?)?(?:改|更改|调整|变更|推迟|提前|延|推后|挪|调)" +
  "|(?:interview\\s+)?(?:has been|have been|was|is|will be|got|needs? to be|has to be|must be)\\s+(?:now\\s+)?(?:moved|rescheduled|postponed|changed|pushed|brought forward|shifted)\\b)", "iu");
/** "12月28日的面试时间由 14:00 改到…": the day of the interview that moves. */
export const DAY_OF_MOVED = /^[日号]?(?:的)?(?:[一二三四初终]面|面试|笔试|测评)(?:时间)?\s*(?:由|从)/u;
/** "12月28日14:00的面试，我们需要改期": said later in the sentence of the time, with no new one. */
export const PUT_OFF_LATER = /(?:需要?|要|因[^，,]{0,12}|将|得|须|只能)(?:改期|推迟|延期|延后|顺延|重新(?:安排|约))(?![为到至成在])|\b(?:need|have|has|must) to (?:reschedule|postpone)\b(?!.*\bto\s+\d)|\bneeds? to be (?:rescheduled|postponed)\b(?! to\b)/iu;
export const IF_ASKED = /如|若|是否|请(?:联系|提前|回复我)|\b(?:if|should|unless)\b/iu;
/** Office hours under a notice are no appointment. */
export const CONTACT = /咨询|联系|来电|致电|工作时间|受理时间|\boffice hours\b|\b(?:reach|call|contact) us\b/iu;
/** A new day in words that are not read as one. */
export const OTHER_DAY = /次日|第二天|翌日|隔天|下+个?(?:周|星期|礼拜)(?![一二三四五六日天末])|\bnext (?:week|day)\b(?!\s+on)|\bfollowing (?:week|day)\b|\bday after\b/iu;
export const SAME_CLOCK = /时间(?:点)?不变|同一时间|\bsame time\b/iu;
