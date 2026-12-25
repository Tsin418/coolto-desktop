import { plainWords } from "./browser-click-words.js";
import { showsToOthers } from "./browser-commit-words.js";
import { asksFacts, choosingSends, decidesNow } from "./browser-safe-answers.js";
import { bareWords } from "./browser-safe-words.js";

/**
 * What is the user's alone, wherever it stands in a text: to send, to reach somebody, to be seen, to accept, to
 * pay, to say whether one looks for a job. Read where only the shape of an element is known, such as a tab.
 */
const TOUCHES = new RegExp([
  "投(?![入资稿影诉标保票])|直达|送达|内推|自荐|举荐|推荐[给我]|报名|应[聘征]|提交|发送|寄出|递(?:交|送|简历)",
  "沟通|招呼|联系(?!人|方式|地址|电话)|聊|约[面见谈]|搭讪|[加换](?:个|他|她|ta)?(?:微信|电话|手机|好友|联系方式)|群发|私信|拨打|收件人|发给",
  "^(?:在线|隐身|上线|离线)$|公开(?!课|赛|招|发表)|开放(?!职位|岗位|时间|日|式|平台|大学|课程|性)|曝光|发布(?!会|时间|日期|的)|分享(?!会)|共享|同步|转[发交]|授权|解锁|可见",
  "接受|拒绝|婉拒|同意|放弃|签[署约字收]|参加|出席|预[约定]|确认|离职(?!原因|时间|证明)|在职(?!培训|研究生)|到岗(?!时间)|考虑|看看机会|感兴趣",
  "购买|支付|付[款费]|开通|订阅|领取|加入|续费|升级|删除|清空|撤[回销]|注销",
  "\\b(?:apply|submit|send|referr?(?:al|ed)?|nominate|sign up|enrol+|register)\\b", "\\b(?:message|chat|contact(?! (?:info|details|person))|connect|call|reach out|greet|nudge|follow|recipient)\\b",
  "\\b(?:share|publish|unlock|sync|visible)\\b|\\bmake .*public\\b", "\\b(?:accept|decline|agree|confirm|book|reserve)\\b|\\bopen to (?:work|offers|opportunities)\\b|\\blooking for\\b|\\binterested\\b",
  "\\b(?:buy|pay now|subscribe|upgrade|join|delete|withdraw)\\b",
].join("|"), "iu");
/** A question, and what was done before: "如何联系我们", "投递过的职位", "申请须知". */
const ONLY_TELLS = /[?？]$|^(?:如何|怎[么样]|为什么|什么|多久|是否|能否|(?:how|what|why|when|where|who|can|do|does|is|are|will|should)\b)|[过已](?!滤)|记录|历史|须知|说明|指南|流程|规则|要求|攻略|技巧/iu;

/** Whether an unknown text speaks of something that is the user's. */
export function touches(text: string): boolean {
  const said = plainWords(text);
  return TOUCHES.test(bareWords(said)) && !ONLY_TELLS.test(said);
}

const GOES_AHEAD = /\b(?:sure|ready|want|like|shall|attend|leave|discard|continue|proceed|save)\b/iu;
/** Whether "Yes" to this tells something about the user: "Are you willing to relocate?". Else it may say to go ahead. */
export function yesTellsAFact(asked: string): boolean {
  const said = plainWords(asked);
  return asksFacts(said) && !decidesNow(said) && !GOES_AHEAD.test(said) && !TOUCHES.test(said);
}

const CHOOSES = /选|挑|哪|谁|把|确认|\b(?:choose|select|pick|which|who|whom)\b/iu;
const APPOINTS = /面试|笔试|通话|\b(?:interview|slot|appointment)\b/iu;
/** Jobs to apply for are looked at first. What a press on one of them sends is told by the page. */
const JOBS_TO_APPLY_FOR = /(?:投递|应聘|申请)(?:的|心仪|意向)*(?:岗位|职位)|(?:岗位|职位)[^，。]{0,6}(?:投递|应聘|申请)/gu;

/** Whether what stands over a row of things to choose from makes the choice reach somebody or decide something. */
export function headsADecision(over: string): boolean {
  const said = plainWords(over);
  const rest = said.replace(JOBS_TO_APPLY_FOR, "");
  return decidesNow(said) || choosingSends(said, false) || CHOOSES.test(said) && (touches(rest) || APPOINTS.test(rest) && !ONLY_TELLS.test(rest));
}

/** Who may see the user is kept there, for everybody at once: "隐私设置", "谁可以看到我". */
const SETTINGS = new RegExp("(?:隐私|可见|公开|求职状态|屏蔽)[^，。]{0,4}(?:设置|范围|管理)|谁可以(?:看|联系)|(?:简历|资料|档案|主页|联系方式|手机号?)[^。?？]{0,8}(?:公开|可见|开放)|(?:企业|公司|hr|招聘[者方]|所有人) ?可见" +
  "|\\b(?:privacy|visibility) (?:settings|preferences|options)\\b|\\bwho can (?:see|view|contact|find)\\b|\\bvisible to\\b", "iu");
export function keepsASetting(lines: readonly string[]): boolean {
  return lines.map((line) => plainWords(line)).some((line) => line !== "" && (SETTINGS.test(line) || showsToOthers([line]) !== ""));
}
