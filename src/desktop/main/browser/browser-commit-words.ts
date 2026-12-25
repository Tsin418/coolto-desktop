/**
 * Buttons that commit the user to something other than an application: money, an answer to an
 * interview or offer, access to an account, or a profile that others can see. Read after `plainWords`.
 */
const AT_ONCE = "(?:立即|马上|确认|确定|现在|我要|去|前往|一键)*";
const PAYS = [
  `^${AT_ONCE}(?:支付|付款|付费|购买|充值|续费|下单|结算)(?!方式|记录|历史|经验|产品|业务|系统|宝)`, `^${AT_ONCE}开通(?:会员|vip|服务|套餐|权益|高级)`, `^${AT_ONCE}(?:升级|成为)(?:会员|vip)`,
  "^(?:pay|buy|purchase|check ?out)(?: (?:now|with|for|\\$).{0,30})?$", "^(?:place (?:my |your )?order|upgrade(?: now| to .{1,20})?|subscribe(?: now)?|start (?:my |your )?(?:free )?trial)$",
];
const INVITED = "(?:面试|邀请|邀约|offer|录用|录取|入职|职位邀请)";
const REPLIES = [
  `^${AT_ONCE}(?:接受|同意|拒绝|婉拒|谢绝|放弃|答复|回复)(?:该|此|本次|这个|这份|这次)?${INVITED}(?:邀请|通知)?$`, `^${AT_ONCE}(?:准时|按时)?(?:参加|到场|出席|赴约)(?:该|此|本次)?(?:面试|笔试|宣讲会?)?$`,
  "^(?:婉拒|谢绝|改约|申请改期)$", "^(?:accept|decline|reject|turn down)(?: (?:the|this|your|my))? (?:offer|interview|invitation|invite|request)$", "^(?:confirm|decline) (?:attendance|interview|my .{1,20})$",
];
const LETS_IN = [
  "^(?:确认|同意|一键|立即|去)?授权(?:登录|访问|并.{1,6})?$", "^(?:同意并)?允许(?:访问|获取|使用).{0,10}$", "^authori[sz]e(?: .{1,40})?$", "^(?:allow|grant)(?: access| permission)(?: .{1,30})?$",
];
const TO_WHOM = "(?:企业|公司|猎头|招聘方|招聘者|雇主|hr|所有人)";
const TELLS_OTHERS = [
  `(?:向|对|给)(?:所有|全部|任何|其他)?${TO_WHOM}.{0,6}(?:公开|开放|展示|可见|推荐)`, "^(?:一键)?(?:公开|开放)(?:我的)?(?:在线|附件)?(?:简历|资料|档案|主页)$", "公开我的(?:简历|资料|联系方式|档案)",
  `允许${TO_WHOM}.{0,4}(?:联系|查看|搜索|下载)`, `^推荐给(?:.{0,4})${TO_WHOM}$`, "(?:一键|批量)?群发(?!邮件系统|经验)", `^(?:一键|极速|闪电|快速)求职$`, "^(?:邀请|通知|推荐给|分享给)(?:好友|朋友|同事|ta).{0,6}$",
  "^(?:我)?(?:想要|想|愿意)(?:立即)?联系(?:ta|他|她|对方|hr)?$",
  "\\bshare (?:my |your )?(?:profile|resume|cv|details|data|information|contact\\w*)(?: \\w+)? with\\b", "\\b(?:profile|resume|cv)\\b[^.]{0,20}\\b(?:visible|searchable|discoverable) (?:to|by)\\b",
  "^(?:make|set) (?:my |your )?(?:profile|resume|cv) (?:public|visible)", "\\blet (?:recruiters|employers|companies) (?:contact|find|see|message)\\b",
];
/** What cannot be taken back once it begins: a timed test, a recording, a signature, a booked hour. */
const BEGINS = [
  `^${AT_ONCE}(?:开始|进入|参加)(?:答题|作答|测评|测试|考试|笔试|(?:视频|在线|ai)?面试|录制|录音|录像|拍摄)$`, `^${AT_ONCE}进入(?:面试|考)(?:间|室|场)$`,
  "^(?:start|begin|take|enter|launch)(?: (?:the|my|your|an?))?(?: \\w+)? (?:assessment|test|exam|quiz|interview|recording|challenge)$", "^(?:start |begin )?recording$",
  `^${AT_ONCE}(?:在线|电子)?(?:签署|签约|签字|签收)(?:并.{1,6}|offer|合同|协议|文件)?$`, "^(?:e-?)?sign (?:now|here|it|(?:the |this |my )?(?:document|offer|contract|agreement)|and .{1,20})$",
  `^${AT_ONCE}(?:预约|预定|选定)(?:该|此|这个)?(?:面试|笔试|时间|时段|场次)?$`, "^(?:book|reserve|re-?schedule|schedule)(?: (?:this|the|my|your|an?))? (?:slot|time|interview|appointment|call|meeting)$", "^book now$",
];
/** Done to the account or to others in the user's name, also by a helper of the site that applies on its own. */
const IN_YOUR_NAME = [
  `^(?:确认)?(?:拉黑|举报|屏蔽)(?:该|此|这个|这家)?(?:${TO_WHOM}|职位|岗位|ta|对方)?$`, "^(?:block|report)(?: (?:this|the))?(?: (?:company|recruiter|employer|job|user))?$",
  "^(?:开启|启用|打开|立即)?(?:ai|智能|自动|一键|帮我)+(?:代投|海投|托管|打招呼|沟通|回复)$", "^(?:一键)?(?:刷新|置顶|擦亮|曝光|推广)(?:我的)?(?:在线)?简历$",
  "^(?:一键)?同步(?:简历)?(?:到|至).{1,10}(?:平台|网站|渠道)$", "^(?:确认|立即)?加入.{0,6}人才(?:库|社区)$", "^join (?:our |the |your )?talent (?:pool|community|network)$", "^(?:立即|马上)?领取(?:红包|奖励|优惠券|礼包|会员)$",
];
const COMMITS = new RegExp([...PAYS, ...REPLIES, ...LETS_IN, ...TELLS_OTHERS, ...BEGINS, ...IN_YOUR_NAME].join("|"), "iu");
const VISIBLE = new RegExp(TELLS_OTHERS.join("|"), "iu");
const REPLIES_OR_BINDS = new RegExp([...REPLIES, ...LETS_IN, ...BEGINS, ...IN_YOUR_NAME].join("|"), "iu");
const closeUp = (text: string): string => text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").replace(/(?<=\p{Script=Han}) | (?=\p{Script=Han})/gu, "");

/** The words of a button that commits the user, else "". */
export function commitWord(texts: readonly string[]): string {
  return texts.map(closeUp).find((text) => text.length <= 60 && COMMITS.test(text)) ?? "";
}

/** The same for an entry of a list: "接受 Offer", "预约面试". What it says of money is an answer there. */
export function replyWord(texts: readonly string[]): string {
  return texts.map(closeUp).find((text) => text.length <= 60 && REPLIES_OR_BINDS.test(text)) ?? "";
}

/** The same for a tick or a switch, where only showing the user's data to others counts. */
export function showsToOthers(texts: readonly string[]): string {
  return texts.find((text) => text.length <= 160 && VISIBLE.test(text)) ?? "";
}

const HIDES = new RegExp([
  `(?:对|向|不让|不对|避免被?)[^，。]{0,8}${TO_WHOM}[^，。]{0,6}(?:隐藏|屏蔽|保密|不可见|不公开|看到|查看)`, "(?:隐藏|屏蔽|不公开|保密)(?:我的)?(?:在线)?(?:简历|资料|档案)", "仅(?:自己|本人)可见",
  "\\b(?:hide|keep) (?:my |your )?(?:profile|resume|cv)\\b(?!.{0,20}(?:visible|public))", "\\bdo not (?:share|show|sell|disclose) my\\b",
].join("|"), "iu");

/** A tick that keeps the user's data from others; taking it away shows them. */
export function hidesFromOthers(texts: readonly string[]): string {
  return texts.find((text) => text.length <= 160 && HIDES.test(text)) ?? "";
}
