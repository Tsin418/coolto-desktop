import { addressActs, requestSends, requestTells } from "../../../browser/acting-address.js";
import type { ClickTargetHint } from "./browser-click-target.js";
import type { SafeWords } from "./browser-safe-words.js";
import { bareWords, safeWordsOf } from "./browser-safe-words.js";

/** Verbs that make a command of the noun after them: "确认信息", "Share profile". */
const DOES = "确认|确定|核[对实]|同意|接受|拒绝|授权|允许|公开(?!课)|开放(?!性|式|大学|平台|职位|岗位|时间|日|课程)|发布(?!会)|发送|提交|投递|申请|报名|同步|导入|导出|合并|覆盖|保存|取消|撤|删|清(?![华洁关算单明远真])|移除|重置|签署|签订|签收|领取|购买|支付|付款|开通|开启|关闭|启用|绑定|认证|验证|激活|邀请|分享|转发|联系(?!人|方式|地址|电话)|交换|获取|索取|参加|加入|订阅|关注|注销|放弃|选用|使用|立即|马上|一键|自动(?!化|驾驶|控制)";
const DOES_EN = "submit|send|apply|accept|agree|allow|authori[sz]e|confirm|consent|share|publish|post|make|delete|remove|discard|withdraw|sync|import|export|merge|sign|claim|get|buy|pay|start|begin|join|follow|subscribe|invite|contact(?! (?:info|details|person))|message|use|enable|disable|activate|verify|connect|reveal|unlock|request|reject|decline|update|set|let";

const COMMAND = new RegExp(`^(?:${DOES}|刷新|隐藏|解析|去(?!年|世)|我要|我想|快(?![消递餐手运充])|抢|点击|完成|结束(?!日期|时间)|开始(?!日期|时间)|启动|退出|拉黑|屏蔽(?!词)|举报(?!须知)|沟通(?!记录|能力|方式)|聊|打招呼|推荐给|预约|签约(?!主体)|续(?!航)|升级|刷新|置顶|(?:全部|一键)(?:已读|标[为记]|忽略|处理)|标[为记]|mark (?:all|as)\\b|通知(?!公告|设置)|收下|送(?!货)|寄(?!宿)|交(?![互通易大流替叉])|递(?![归增进]))` +
  `|^(?:${DOES_EN}|book|reserve|schedule|chat|call|register|log ?(?:in|out)|finish|complete|proceed|continue|next|yes|ok(?:ay)?|go|do|try|take|enter|upgrade|enroll|refer|block|report|refresh|boost|notify|hire)\\b`, "iu");

/** Reads like something to do. Where the page itself shows what is pressed, such as a tab, only this speaks against it. */
export function readsAsCommand(text: string): boolean {
  const bare = bareWords(text);
  return COMMAND.test(bare) && !safeWordsOf(bare).includes("name");
}

/** Parts of a name in the code that no safe button has, whatever stands beside them. */
const HARD = /^(?:submit|submits|submission|toudi|tijiao|fasong|deliver|send|sends|greet|goutong|zhaohu|pay|payment|purchase|checkout|withdraw|revoke|agree|authori[sz]e|consent|publish|signature|finali[sz]e|logout|signout)$/u;
/** These also name a module or a field, so a word of the button's own kind beside them explains them. */
const SOFT = /^(?:apply|order|delete|del|remove|destroy|accept|finish|commit|join|sign|book|share|connect|chat|contact|message|invite|subscribe|unsubscribe|reject|refuse|decline|follow|register|login|bind|sync|refresh|top)$/u;
const OWN = /^(?:add|new|create|edit|update|save|draft|temp|cancel|close|back|prev|previous|return|expand|collapse|fold|toggle|more|show|hide|view|open|read|details?|preview|filters?|search|query|sort|order|tabs?|nav|page|pager|pagination|next|upload|file|attach|browse|select|choose|pick|picker|reset|list|menu|month|year|slide|dialog|modal|popup|tour)$/u;
/** A class often only lends its colours ("submit-btn"), but nothing is styled as one of these that is none. */
const CLASS_SAYS = /^(?:toudi|tijiao|fasong|deliver|greet|goutong|zhaohu|startchat|withdraw|revoke|payment|checkout)$/u;
const SEARCHES = /^(?:filters?|search|query|draft|valid(?:ate)?|check|sort)$/u;
/** "cancelApply" takes an application back; "cancelSubmit" only closes the window that asks. */
const TAKEN_BACK = /^(?:apply|application|order|interview|deliver|delivery|toudi|offer|appointment)$/u;

function partsOfNames(names: readonly (string | null | undefined)[]): string[][] {
  return names.map((name) => (name ?? "").replace(/([a-z0-9])([A-Z])/gu, "$1-$2").toLowerCase().split(/[^a-z]+/u).filter(Boolean)).filter((parts) => parts.length);
}

/** The functions a button calls and the addresses in its code. A bare `submit()` may keep a draft or start a search; the page is kept from sending. */
function namesInCode(code: string): string[] { return [...code.matchAll(/([\w$]+)\s*\(/gu)].map((call) => call[1]!).filter((name) => name !== "submit"); }
function addressesInCode(code: string): string[] { return [...code.matchAll(/["'`]((?:https?:\/)?\/[^"'`\s]{1,200})["'`]/gu)].map((found) => found[1]!); }

/** The name in the code or the address that says something else than the button does, else "". */
export function saysOtherwise(hint: ClickTargetHint, kinds: readonly SafeWords[]): string {
  const code = hint.code ?? "";
  const address = addressesInCode(code).find((path) => {
    const url = new URL(path, "https://page.example").href;
    return addressActs(url) || requestSends("POST", url) || requestTells("POST", url);
  });
  if (address) return address.slice(0, 60);
  const leaves = kinds.includes("leave") || kinds.includes("no");
  for (const parts of partsOfNames([hint.name, hint.id, hint.testId, ...namesInCode(code)])) {
    const has = (pattern: RegExp) => parts.some((part) => pattern.test(part));
    const name = parts.join("-");
    if (leaves && has(/^(?:cancel|quxiao)$/u)) { if (has(TAKEN_BACK)) return name; continue; }
    if ((has(HARD) && !has(SEARCHES)) || (has(SOFT) && !has(OWN))) return name.slice(0, 60);
  }
  const styled = leaves ? undefined : partsOfNames((hint.className ?? "").split(/\s+/u)).find((parts) => parts.length <= 4 && parts.some((part) => CLASS_SAYS.test(part)));
  return styled ? styled.join("-").slice(0, 60) : "";
}
