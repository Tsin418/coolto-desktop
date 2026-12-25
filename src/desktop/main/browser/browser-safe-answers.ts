import { isUserOnlyStatement } from "../../../browser/user-only-statement.js";
import type { ClickTargetHint, PressEvidence } from "./browser-click-target.js";
import { plainWords } from "./browser-click-words.js";
import { replyWord, showsToOthers } from "./browser-commit-words.js";
import { contactWord } from "./browser-contact-guard.js";
import { readsAsCommand } from "./browser-safe-names.js";
import { bareWords } from "./browser-safe-words.js";
import { isCommandEntry } from "./browser-send-words.js";

/** What an answer decides or does, judged by its question and by its own words. The role of an element proves neither. */

const DOES = "(?:投递|提交|发送|寄出|送出|递交|应聘)";
/** Questions whose answer does something at once, or lets others see the user's data. Asking what was or could be is ordinary. */
const DECIDES = new RegExp([
  `(?:自动|立即|现在|马上|直接|同时|一并|确[定认]|是否|要不要|准备)(?:(?![过了曾的])[^，。?？]){0,6}${DOES}(?!过|了|的)`,
  "(?:自动|立即|现在|马上|直接|确[定认])(?:(?![过了曾的])[^，。?？]){0,4}申请(?!过|了|人|的|材料|表)",
  "(?:授权|允许|同意)[^。?？]{0,20}(?:简历|资料|信息|联系方式|数据|查询|核实|背调|企业|公司|平台|第三方|我们)", "授权(?!专利)",
  "(?:简历|资料|档案|主页)[^。?？]{0,10}(?:公开|可见|开放|隐藏)", "(?:企业|公司|hr|招聘者|招聘方|对方|他人|别人|所有人) ?可见|(?:向|给|对)(?:企业|公司|hr|招聘者|招聘方|对方|他人|别人|所有人|平台)[^。?？]{0,4}(?:展示|公开|开放|显示|发送|透露)", "(?:让|给|被|供)[^。?？]{0,10}(?:看[到见]|查看|浏览|联系|搜索?到|找到)",
  "联系(?:我|您|你)的?[^。?？]{0,6}(?:雇主|单位|公司|领导|主管|上级|同事|证明人|推荐人)", "(?:推荐|转|调剂?)(?:至|到|给)(?:其他|别的)(?:岗位|职位|部门|公司|企业)", "\\bcontact (?:your|my) (?:(?:current|previous|present|former|last) )?(?:employers?|managers?|supervisors?|references?)\\b",
  "(?:简历|资料|信息|联系方式|手机号?|电话|微信)(?:转)?(?:留|推荐|转|共享|分享|提供|交|开放|展示|透露|发送?|投递?|递|寄|传|同步)(?:给|到|至)(?!邮箱|以下)", "\\bwho (?:should|can|will|may) (?:receive|get|see|view|contact)\\b", "(?:公开|开放|展示|推荐)给|(?:公开|开放)(?:我的|简历|资料)|谁可以(?:看|联系)|加入[^。]{0,8}(?:库|社区|名单|计划)|(?:将|把)(?:我|您|你)的(?:个人)?(?:简历|资料|档案|联系方式|手机号?|作品)",
  "(?:接受|同意|参加|出席)(?!过|了)[^。?？]{0,6}(?:offer|录用|邀请|邀约)(?!码)",
  // "Ready?" and "都核对好了吗" ask whether to go ahead.
  "(?:核对|检查|准备|确认|填写?|都|想)好了?(?:吗|没|么|[?？])|就这样[^。]{0,4}[吗?？]|没问题了?[吗?？]|最后(?:一步|确认)", "\\b(?:all set|good to go|are you ready|looks? (?:good|right|ok))\\b|^(?:ready|done|finished)\\?",
  "\\b(?:ready|want|sure)\\b[^.?]{0,24}\\b(?:submit|send|apply)\\b", "\\b(?:submit|send|apply)(?: (?:it|this|the|your|my|for|job|role|resume|cv|application))* (?:right )?(?:now|automatically)\\b|\\bauto(?:matically|-)? ?(?:apply|submit|send)\\b",
  "\\b(?:allow|let|permit|authori[sz]e|share)\\b[^.?]{0,40}\\b(?:that|us|recruiters?|employers?|compan(?:y|ies)|third part(?:y|ies)|profile|resume|data)\\b", "\\bvisib(?:le|ility)\\b|\\bdiscoverable\\b|\\btalent (?:pool|community|network)\\b|#open ?to ?work\\b|\\bwho can (?:see|view|contact|message)\\b|可见范围",
].join("|"), "iu");

/** Whether answering this question decides something that is the user's: to send, to authorise, to be seen. */
export function decidesNow(asked: string): boolean {
  const said = plainWords(asked);
  return DECIDES.test(said) || isUserOnlyStatement(said);
}

const GOES = "(?:投递|发送|提交|递交|寄出|申请)(?!过|了)";
const FILE = "(?:简历|履历|附件|作品集?)";
const CHOOSES_WHAT_GOES = new RegExp([
  // An hour is booked by picking it, unless something else confirms it.
  "^(?:可选|可约|可?预约)?(?:的)?(?:面试|笔试|通话|沟通)[^。?？]{0,4}(?:时间|时段|场次|日期)",
  "(?:选择|预约|挑选)[^。?？]{0,6}(?:面试|笔试|通话|沟通)[^。?？]{0,4}(?:时间|时段|场次|日期)|\\b(?:choose|select|pick|book)\\b[^.?]{0,24}\\b(?:interview|call|meeting)\\b[^.?]{0,12}\\b(?:times?|slots?|dates?)\\b",
  `(?:选择|挑选|选取|使用|哪[一份个])[^。?？]{0,8}(?:${GOES}[^。?？]{0,8}${FILE}|${FILE}[^。?？]{0,6}${GOES})`, `^${GOES}(?:的|用的?)?${FILE}$`,
  "\\b(?:choose|select|pick|which|use)\\b[^.?]{0,24}(?:\\b(?:submit|send|apply)\\b[^.?]{0,24}\\b(?:resume|cv|file)\\b|\\b(?:resume|cv|file)\\b[^.?]{0,24}\\b(?:submit|send|apply)\\b)",
].join("|"), "iu");

/** "选择投递的简历" only chooses where another button sends it; without one, choosing may be the sending. */
export function choosingSends(asked: string, sentElsewhere: boolean): boolean {
  return !sentElsewhere && CHOOSES_WHAT_GOES.test(plainWords(asked));
}

/** What applications ask about the user. Anything else that is asked outside a form may work at once: "默认简历", "您的决定". */
const ASKS_FACTS = new RegExp("城市|地[点区址]|居住|户籍|籍贯|天数|次数|人数|(?:列表|地图|卡片|网格)(?:模式|视图)?|省份?|国家|学[历位校院]|院[校系]|系别|专业|方向|领域|现状|班级|行业|职[位业能级称]|岗位|部门|薪|工资|年限|年龄|经[验历]|技能|能力|语言|水平|证书|时间|日期|年份|月份|周期|多久|多少|几[年天次个]|类[型别]|性质|规模|方式|来源|渠道|出差|加班|调剂|倒班|轮班|毕业|在校|届|政治面貌|婚|原因|爱好|特长|工具|框架|内容|范围(?!可见)|程度|意向(?!书)|期望|目前|当前|曾经?|熟悉|擅长|优势|情况|哪|得知|了解到|听说|推荐人|是否|能否|可否|有无|有没有|会不会" +
  "|\\b(?:years?|experience|degree|education|school|university|major|field|industry|location|city|country|state|region|office|team|department|skills?|languages?|level|type|size|salary|date|time|period|availab(?:le|ility)|notice|source|hear|how|what|which|when|where|why|are|do|does|did|have|has|can|could|will|would|is|were|was)\\b", "iu");
/** Asks what the user thinks of a job, a company or a talk: the answer is told to them. */
const ASKS_OPINION = /适合(?:您|你|我)|满意|评价|评分|打分|反馈|感兴趣|(?:喜欢|考虑)(?:这|该|此)|\b(?:rate|rating|feedback|satisfied|interested in this|good fit)\b/iu;
export function asksFacts(asked: string): boolean { return ASKS_FACTS.test(plainWords(asked)) && !ASKS_OPINION.test(plainWords(asked)); }

/** What stage something is in, asked outside a form, is changed there: "进展", "Status". */
const STATE = /(?:进展|进度|状态|阶段)$|\b(?:status|stage|progress)$/iu;
export function setsState(asked: string): boolean { return STATE.test(bareWords(plainWords(asked))); }

/** A row that begins with who speaks: "HR：方便发一份简历吗？". What stands below is a reply, and is sent as one. */
const SPEAKS = /^(?:hr|对方|招聘者|招聘官|招聘方|面试官|猎头|客服|recruiter|hiring manager|[\p{Script=Han}]{1,4}(?:经理|总监|主管|女士|先生|老师|小姐)|[\p{Script=Han}]{1,3}hr)\s*[:：]/iu;
/** "猜你想说", "快捷回复": what stands below is offered to be sent. */
const OFFERS_WORDS = /猜你(?:想|要)[说问聊]|(?:你|您)?(?:可以|可能想)(?:这样)?[说问聊]|快[捷速](?:回复|提问|用语|语)|常用[语句]|推荐(?:回复|提问|话术)|\b(?:suggested|quick|smart) (?:repl(?:y|ies)|messages?|responses?)\b/iu;
export function speaks(asked: string): boolean { return SPEAKS.test(plainWords(asked)) || OFFERS_WORDS.test(plainWords(asked)); }

/** An answer that itself asks or greets somebody is a message: "请问还招人吗", "您好，我想了解一下". */
const ADDRESSES = /(?:吗|呢|么)[?？。]?$|[?？]$|^(?:请问|您好|你好|hi\b|hello\b|dear\b)|(?:我)?对(?:贵司|该|这个|此)?(?:岗位|职位|公司)[^，。]{0,4}(?:感兴趣|有兴趣)/iu;
export function addressesSomebody(texts: readonly string[]): boolean { return texts.map(plainWords).some((text) => ADDRESSES.test(text)); }

/** An entry of a list that does something: "提交申请", "删除简历", "立即沟通". Answers such as "主动投递" and "沟通" are none. */
export function isActionEntry(text: string): boolean {
  const said = plainWords(text);
  return isCommandEntry(said) || showsToOthers([said]) !== "" || contactWord({ tagName: "LI", role: "option", ariaLabel: "", text: said } as ClickTargetHint) !== "";
}

/** "前端工程师 · 一键投递" and "加入清单并立即发出" are an answer and a command in one. */
export const APART = /[·•|｜,，;；。!！\n\t]|\s[-–—/／]\s|并且?(?=\p{Script=Han}{2})|然后|随后|同时|\s(?:and|then|&)\s/iu;
/** What a person is ready for or has done, although it begins like a command: "接受调剂", "立即到岗", "参加过". */
const TELLS = new RegExp("^(?:不?(?:接受|同意|服从)(?:(?!面试|笔试|邀请|录用|offer)[^，。]){0,6}(?:安排|分配|调剂|调配|调动)|不?(?:接受|同意|参加|加入|放弃)(?:出差|加班|轮班|倒班|夜班|外派|异地|驻场|[^，。]{0,6}工作|分配)|(?:立即|马上|随时|现在)(?:可以?|就能)?(?:到岗|入职|上岗|到职|上班|开始工作|可用)" +
  "|[^，。]{1,8}过(?:[^，。]{0,8})?$|使用[^，。]{1,8}(?:作为|作|相同|一致|登录)|使用(?:同|现)|use (?:the |my )?(?:same|home|current|existing)\\b|(?:start|join)(?:ed|ing)? (?:immediately|in|within)\\b)", "iu");
/** Such names only begin like a verb: "验证工程师", "交换生", "支付宝". */
const NAMES_THING = /(?:工程师|[师员生]|经理|总监|主管|助理|顾问|专业|学院|大学|[科哲文理工法医农]?学|系统?|公司|集团|科技|网|平台|行业|岗位?|支付宝|报表|技术|开发|管理|能力|经[验历]|方式|技巧|渠道|协调|表达)$|\b(?:engineer|manager|designer|analyst|scientist|specialist|developer|assistant|center|centre|support|services?)s?$/iu;
/** A field that asks what to do with something offers commands. So may a list without any name. */
const DEALS_WITH = /处理|操作|动作|回复|答复|处置|怎么办|\b(?:actions?|respond|response|reply|decision)\b/iu;

/** Done at once in any list, also in that of a form. */
const AT_ONCE = /^(?:立即|马上|立刻|即刻)(?!可?(?:到[岗职]|入职|上岗|上班|开始))\p{Script=Han}{2}|覆盖|海投|代投|[即秒闪]投|一键|(?:确认|准时|按时)(?:参加|出席|到场)|并(?:且)?(?:立即)?(?:发[送出]|投递|提交|沟通)|(?:接受|拒绝|婉拒)[^，。]{0,4}(?:offer|录用)|\b(?:overwrite|auto-?apply|one-?click)\b/iu;
/** Throws away what is filled in, or puts something older in its place. */
const REPLACES = /^(?:清[空除]|重置|重填|重新(?:填写|开始)|丢弃|放弃(?:草稿|修改|申请|填写)|撤[回销]|删除)|^(?:继续)?(?:使用|沿用|复用|套用|导入)[^，。]{0,4}(?:上[次一]|之前|以前|历史|最近|已有)|^(?:clear|reset|start over|discard|delete|withdraw)\b|^(?:use|reuse|copy|import)\b[^.]{0,16}\b(?:last|previous|earlier)\b/iu;
/** Who may see it: a setting, whatever its question says. */
const AUDIENCE = /^(?:所有人|任何人|所有(?:企业|公司|用户|会员)|(?:仅|只有?)[^，。]{1,8}可见|[^，。]{0,8}可见)$|^(?:everyone|anyone|public|all [a-z ]{0,12}members|(?:recruiters|connections|members) only|only (?:me|recruiters|connections))$/iu;
/** Reaches somebody, replaces or gives something up, wherever it stands in the words. */
const REACHES_OUT = new RegExp("投(?![入资稿影诉标])|沟通|招呼|联系|聊|认识|约[面见]|(?:参加|出席|到场)[^，。]{0,12}(?:面试|笔试|宣讲)|(?:接受|拒绝|确认)[^，。]{0,6}(?:邀请|面试|入职)|导入|同步|授权|公开(?!发表|课|赛|招)|开启|订阅|置顶|曝光|支付|购买|签[署约字收]|预约|撤[回销]|删除|清空|注销|转[发交]|分享|推荐给|通知|告诉" +
  "|\\b(?:apply|send|submit|message|contact|chat|connect|import|sync|share|publish|boost|subscribe|accept|decline|withdraw|delete|invite|notify)\\b", "iu");
/** "不公开", "投递过", "已联系": nothing is done now. */
const NOT_NOW = /不|未|没|无|过|已|曾|\b(?:no|not|never|have|had|was)\b/iu;
/** What a source or a way of being reached is asked for: "招聘网站投递", "电话联系". */
const ASKS_HOW = /渠道|来源|途径|方式|得知|了解到|听说|\b(?:hear|source|how|channel|method)\b/iu;

/** Where an answer stands. `form`: other questions, or a button that sends them, so that choosing alone does nothing. `menu`: its question does not tell. */
export type AnswerPlace = "form" | "alone" | "menu";

/** The words of an answer that would do something at once, else "". */
export function answerDoes(texts: readonly string[], asked: string, place: AnswerPlace = "form"): string {
  const question = plainWords(asked);
  const isMenu = place === "menu" || place === "alone" && !/\p{L}/u.test(question) || DEALS_WITH.test(question);
  return texts.map(plainWords).find((text) => {
    const parts = [text, ...text.split(APART)].map((part) => bareWords(part ?? "")).filter(Boolean);
    // "参加" under "能否参加面试" only repeats what was asked.
    if (AT_ONCE.test(text) || AUDIENCE.test(bareWords(text)) || REPLACES.test(bareWords(text)) || parts.some((part) => isActionEntry(part) || replyWord([part]) !== "" && !(part.length <= 3 && question.includes(part)))) return true;
    if (parts.some((part) => TELLS.test(part)) || NAMES_THING.test(bareWords(text))) return false;
    return isMenu && readsAsCommand(text) || place !== "form" && REACHES_OUT.test(text) && !NOT_NOW.test(text) && !ASKS_HOW.test(question);
  })?.slice(0, 60) ?? "";
}

/** A tick that tells others is no fact about the user, also among the questions of a form. */
const TELLS_OTHERS = /(?:替|帮|代|为)我|^(?:并|同时|请)?(?:帮我|自动)?(?:通知|告诉|告知|联系|邮件|短信|抄送|转发|分享|同步|推荐给|订阅|公开|发[送布])(?!过|员|能力)|^(?:每[日天周月]|定期|及时)?(?:推送|接收|收到|接受)[^，。]{0,10}(?:推送|通知|提醒|邮件|短信|资讯|推荐|岗位|职位)|^(?:please )?(?:send|email|text|alert|remind|keep) me\b|\b(?:job alerts?|newsletters?)\b|^(?:please )?(?:notify|tell|e-?mail|text|contact|share|sync|forward|subscribe|publish|post)\b/iu;

/** A switch or a tick that only narrows a list down. */
const NARROWS = /^(?:只|仅)(?:看|显示|限|展示|要|查看)|^(?:隐藏|不看|排除|过滤|不显示)|\bonly\b|^(?:hide|exclude|include|show) /iu;

/** Why a tick that stands for itself is the user's, else "". A switch is a setting: it works the moment it is turned. */
export function whyNotTick(texts: readonly string[], evidence: PressEvidence, inForm: boolean): string {
  const names = (texts.length ? texts : [evidence.asked]).map(plainWords).map(bareWords).filter(Boolean);
  const isSwitch = evidence.alone === "switch";
  const narrows = names.length > 0 && names.every((name) => NARROWS.test(name));
  const does = answerDoes(names, "", !narrows && (isSwitch || !inForm) ? "menu" : "form");
  const tells = narrows ? "" : names.find((name) => TELLS_OTHERS.test(name) || decidesNow(name));
  if (does || tells) return `「${(does || tells!).slice(0, 60)}」一勾就生效，不是要回答的问题`;
  return isSwitch && !inForm && !narrows && !evidence.filters ? `「${(names[0] ?? "").slice(0, 40)}」是个开关，一拨就生效，看不出会改掉什么` : "";
}
