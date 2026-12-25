const LINK = /https?:\/\/[^\s，。；、（）()【】《》"'<>]+/gu;
const MEETING =
  /meeting\.tencent\.com|voovmeeting|zoom\.(?:us|com\.cn)|teams\.(?:microsoft|live)\.com|meet\.google\.com|(?:vc|meetings?)\.(?:feishu|larksuite)|meeting\.dingtalk|webex\.com|showmebug|nowcoder|mokahr/iu;
/** Words in front of the link of an interview or a test; "查看隐私政策" has none of them. */
const LEADS_THERE = /地[点址]|会议|链接|入会|面试|笔试|测评|作答|点击|进入|登录|参加|\b(?:join|link|location|meeting|interview|assessment|test)\b/iu;
/** Links beside the way to the interview: a map, a form to fill in, the site of the company. */
const LEADS_ELSEWHERE = /退订|unsubscribe|路线|导航|地图|交通|停车|官网|了解|隐私|填写|登记|表|问卷|准备|资料|简历|\b(?:map|directions|form|website|privacy|learn more)\b/iu;

const ADDRESS = /(?:(?:面试|笔试|公司|集合)?地\s*[点址]|\b(?:location|address))\s*(?:[:：]|[为是在](?=\s*[\p{Script=Han}\dA-Z]))\s*([^\n。；;]{4,120})/iu;
/** Where the address ends and the notice goes on. */
const AFTER_ADDRESS = /[，,\s]\s*(?=联系|电话|请|需|务必|携带|到|届时|如|并|期待|收到|找|(?:面试|笔试|会议|报到)?时间|会议|链接|https?:|乘车|公交|地铁|附近|导航|交通|时长|预计|面试官|岗位|职位)/u;
/** Held online, or not known yet: no place to go to. */
const NO_ADDRESS = /^(?:线上|在线|远程|电话|视频|腾讯会议|飞书|钉钉|online|remote|via )|待定|另行|通知|稍后|见附件|tbd|to be /iu;

const STREET = /[路街道巷弄]\s*\d*\s*号|\d+\s*(?:号楼|层|楼|室|座)|(?:大厦|大楼|园区|广场|SOHO)|[市区县].{0,12}[区县路]|\b\d+[\w\s.,'-]{0,40}\b(?:street|road|avenue|floor|building|suite|lane)\b/iu;
/** "3楼会议室" is a room; "腾讯会议" and a meeting number are not. */
const ONLINE_MEETING = /https?:|(?:腾讯|飞书|钉钉|线上|在线|视频|电话|云)会议|会议(?:号|链接|ID|密码)/iu;
/** A place one has to go to, as opposed to a link or a meeting number. */
export const isStreetAddress = (place: string): boolean => !ONLINE_MEETING.test(place) && STREET.test(place);

/** Where the interview takes place, when the notice names one place for it. */
export function noticePlace(text: string): string | undefined {
  const links = [...text.matchAll(LINK)].map((match) => ({
    url: match[0].replace(/[.,;:!?]+$/u, ""), before: clauseBefore(text, match.index),
  }));
  const urls = new Set(links.map((item) => item.url));
  const meetings = new Set([...urls].filter((url) => MEETING.test(url)));
  if (meetings.size === 1) return [...meetings][0];
  const there = new Set(links.filter(({ before }) => LEADS_THERE.test(before) && !LEADS_ELSEWHERE.test(before)).map(({ url }) => url));
  const address = ADDRESS.exec(text)?.[1]?.split(AFTER_ADDRESS)[0]?.replace(LINK, "").trim();
  if (meetings.size === 0 && address && address.length >= 4 && !NO_ADDRESS.test(address)) return address;
  if (meetings.size === 0 && there.size === 1) return [...there][0];
  if (meetings.size > 0 || there.size > 0) return undefined;
  return /(?:腾讯会议|会议号|会议\s*ID|meeting id)[^\d\n]{0,8}\d(?:[\d -]{7,13})\d/iu.exec(text)?.[0].trim();
}

/** The words right before a link; it can stand on a line of its own. */
function clauseBefore(text: string, index: number): string {
  return text.slice(Math.max(0, index - 40), index).split(/[，,。；;\n]/u).filter((item) => item.trim()).at(-1) ?? "";
}

export function noticeInterviewer(text: string): string | undefined {
  const labelled = /(?:面试官|\binterviewers?)\s*[:：]\s*([^\n，。；;,]{2,40})/iu.exec(text)?.[1]?.trim();
  if (labelled) return labelled;
  // "面试官是刘工": a name, not "面试官是谁" or "面试官为公司技术负责人".
  return /面试官(?:是|为)\s*([\p{Script=Han}]{1,3}(?:工|总|经理|老师|主管|女士|先生)|[A-Z][A-Za-z]+(?: [A-Z][A-Za-z]+)?)(?=[，,。；;！!）)\s]|$)/u.exec(text)?.[1];
}

/** "预计时长45分钟", "大概1小时", "约半小时"; "提前15分钟" is no length. */
export function noticeDuration(text: string): number | undefined {
  const found = [...text.matchAll(DURATION)]
    .filter((match) => !/(?:提前|推迟|迟到|延后|晚)[^，,。]{0,6}$/u.test(text.slice(0, match.index)))
    .map((match) => Math.round(match[3] ? 30 : match[1]! === "半" ? 30 : hours(match[1]!) * (match[2] === "分钟" ? 1 : 60)))
    .filter((value) => value >= 10 && value <= 600);
  return new Set(found).size === 1 ? found[0] : undefined;
}

const DURATION = /(?:时长|历时|持续|用时|预计|大概|大约|约)(?:约|大约|大概|为|是|需|在|[:：\s])*(\d{1,3}(?:\.5)?|[一两二三]|半)\s*个?\s*(?:(分钟|小时|钟头)(?!内|后|前|到)|(半小时))/gu;
const hours = (value: string): number => ({ 一: 1, 两: 2, 二: 2, 三: 3 }[value] ?? Number(value));
