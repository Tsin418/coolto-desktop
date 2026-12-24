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
const COMMITS = new RegExp([...PAYS, ...REPLIES, ...LETS_IN, ...TELLS_OTHERS].join("|"), "iu");
const VISIBLE = new RegExp(TELLS_OTHERS.join("|"), "iu");

/** The words of a button that commits the user, else "". */
export function commitWord(texts: readonly string[]): string {
  return texts.map((text) => text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").replace(/(?<=\p{Script=Han}) | (?=\p{Script=Han})/gu, "")).find((text) => text.length <= 60 && COMMITS.test(text)) ?? "";
}

/** The same for a tick or a switch, where only showing the user's data to others counts. */
export function showsToOthers(texts: readonly string[]): string {
  return texts.find((text) => text.length <= 160 && VISIBLE.test(text)) ?? "";
}
