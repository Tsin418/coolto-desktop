import { mailSegments } from "./mail-segments.js";
import type { NewApplicationNames } from "./mail-update-types.js";

/** Who sends a notice for a company: job sites, test and meeting services, and mail programs. */
const PLATFORM =
  /^(?:BOSS直聘|BOSS|直聘|猎聘|智联(?:招聘)?|前程无忧|51job|拉勾|牛客|牛客网|实习僧|脉脉|北森|北森测评|Moka|飞书|飞书招聘|钉钉|腾讯会议|企业微信|赛码|赛码网|海纳|海纳AI|小红书|微信|阿里云|LinkedIn|Indeed|Glassdoor|Greenhouse|Lever|Workday|Ashby)$/iu;
const NO_NAME = /通知|邀请|提醒|提示|重要|笔试|测评|面试|验证码|公告|官方|岗位|职位|日程|会议/u;
/** What a company puts behind its name when it recruits. */
const TEAM =
  /[\s·-]*(?:(?:校园|社会|人才)?招聘(?:中心|团队|官方|组|办公室)?|校招|社招|人力资源(?:部|中心)?|人事部?|HR|HRBP|(?:Recruiting|Recruitment|Talent|Careers|Hiring|HR)(?:\s+(?:Team|Acquisition|Department))?)$/iu;
const NAME = "[\\p{Script=Han}A-Za-z0-9&·()（）. -]";
/** Also "C++开发" and "UI/UX设计师". */
const JOB = "(?![+#/. -])[\\p{Script=Han}A-Za-z0-9&·()（）.+#/ -]";

/**
 * The company and the role as the notice writes them, from places that name nothing else. What is not
 * certain stays empty for the user to fill in.
 */
export function noticeNames(text: string): Partial<NewApplicationNames> {
  const body = text.normalize("NFKC");
  const companyName = signature(body) ?? introduced(body) ?? sender(body);
  const role = roleIn(body, companyName);
  return { ...companyName ? { companyName } : {}, ...role ? { roleName: role } : {} };
}

/** 【星河科技】 in front of or behind a text message; two different ones leave it open. */
function signature(text: string): string | undefined {
  const found = new Set([...text.matchAll(/【\s*([^】\n]{2,30}?)\s*】/gu)].map((match) => clean(match[1]!)).filter(Boolean));
  return found.size === 1 ? [...found][0] : undefined;
}

const INTRODUCTIONS = [
  new RegExp(`(?:公司|企业|单位)(?:名称)?\\s*[:：]\\s*(${NAME}{2,30}?)(?=[，,。；;\\n]|$)`, "u"),
  /(?:^|[，,。！!】\s])([\p{Script=Han}A-Za-z0-9]{2,20}?)(?:诚挚|诚|特|现|正式)?邀请[您你](?:参加|完成|进行)(?!腾讯会议|(?:飞书|钉钉)?(?:视频)?会议)/u,
  /\bposition of [A-Z][A-Za-z0-9/&+#. -]{2,50}? (?:at|with) ([A-Z][A-Za-z0-9&' -]{1,40}?)(?=[.,!\n]|\s+(?:and|for|on|we)\b)/u,
  new RegExp(`(?:我是|我们是|这里是)\\s*(${NAME}{2,24}?)(?:公司)?(?:的)?\\s*(?:招聘|HR|人事|人力|hr|的)`, "u"),
  new RegExp(`(?:投递|应聘|申请|加入)了?(${NAME}{2,24}?)的(?=[^，。\\n]{2,24}(?:岗位|职位|一职|岗))`, "u"),
  new RegExp(`感谢您?(?:对|关注|投递|应聘|申请)(${NAME}{2,20}?)(?:的(?:关注|支持|信任|认可)|[，。!！\\n])`, "u"),
  /\b(?:role|position|job|opening|application|applying|interest(?:ed)?)\s+(?:at|to|with|in)\s+([A-Z][A-Za-z0-9&.' -]{1,40}?)(?=[.,!\n]|\s+(?:and|for|has|was|we|on)\b)/u,
];
/** "我是您投递岗位的" names no company. */
const NOT_COMPANY = /您|你|我|贵|现|特|诚|兹|HR|老师|同学|岗位|职位|简历|工程师|经理|专员|本次|this|the /u;

function introduced(text: string): string | undefined {
  for (const pattern of INTRODUCTIONS) {
    const name = clean(pattern.exec(text)?.[1] ?? "");
    if (name && !NOT_COMPANY.test(name)) return name;
  }
  return undefined;
}

/** `发件人：星河科技招聘 <hr@…>`; a person's name has no such ending. */
function sender(text: string): string | undefined {
  const { bodyStart } = mailSegments(text, "2000-01-01")[0]!;
  const name = /^\s*(?:from|发件人|寄件人|寄件者)\s*[:：]\s*"?([^"<\n]{2,40}?)"?\s*(?:<|$)/imu.exec(text.slice(0, bodyStart))?.[1];
  return name && TEAM.test(name) ? clean(name) || undefined : undefined;
}

/** "参加数据分析师的面试" names a job, "参加星河科技的面试" does not. */
const ROLE_WORD = "(?:师|员|经理|开发|运营|产品|设计|算法|测试|前端|后端|数据|市场|销售|实习生?|助理|顾问|主管|总监|管培生|专家|架构|会计|财务|法务|编辑|策划|代表)";
/** "录用您为星河科技的平台开发工程师" names the role behind the last "的". */
const HIRED = "(?:录用|聘用)(?:您|你)?(?:担任|为)\\s*(?:[^，,。；;！!\\n]{0,30}的)?\\s*[「“\"《【]?\\s*";
const ROLES = [
  new RegExp(`${HIRED}(${JOB}{2,30}?)[」”"》】]?\\s*(?:岗位|职位|一职|岗(?!位))`, "u"),
  new RegExp(`${HIRED}(${JOB}{0,20}?${ROLE_WORD})[」”"》】]?(?=[，,。；;！!（(\\s]|$)`, "u"),
  new RegExp(`(?:投递|应聘|申请|面试|竞聘)了?(?:的|我司的?|我们的?)?\\s*[「“"《【]?(${JOB}{2,30}?)[」”"》】]?\\s*(?:岗位|职位|一职|岗(?!位))`, "u"),
  new RegExp(`(?:应聘|面试|申请|投递)?(?:岗位|职位)(?:名称)?\\s*[:：]\\s*[「“"]?(${JOB}{2,30}?)[」”"]?(?=[，,。；;\\n]|\\s+\\p{Script=Han}{2,4}\\s*[:：]|$)`, "u"),
  new RegExp(`(?:投递|应聘|申请)了?的?(${JOB}{2,30}?)(?:岗位|职位)?的?简历`, "u"),
  /\bposition of ([A-Z][A-Za-z0-9/&+#. -]{2,50}?) (?:at|with|in)\b/u,
  /\boffer(?:ing)? (?:you |of employment )?(?:for )?(?:the|a|our) (?:position|role|job) (?:of|as) (?:an? )?([A-Z][A-Za-z0-9/&+#. -]{2,50}?)(?=[.,;!\n]|\s+(?:at|with|in|on|and|starting|reporting|based)\b|$)/u,
  new RegExp(`参加\\s*[「“"《【]?(${JOB}{0,20}?${ROLE_WORD})[」”"》】]?(?:岗位|职位)?的?(?:视频|电话|现场|线上|线下|技术|第?[一二三四]轮){0,2}(?:面试|笔试|测评|[一二三四终]面)`, "u"),
  /\bfor (?:the |our |a |an )?([A-Z][A-Za-z0-9/&+#. -]{2,50}?) (?:role|position|opening|job)\b/u,
  /\b(?:the|our) ([A-Z][A-Za-z0-9/&+#. -]{2,50}?) (?:role|position|opening)\b/u,
];
/** "参加视频面试" names how the interview is held, no job. */
const INTERVIEW_WORDS = /^(?:AI|HR|人事|人力|技术|专业|业务|综合|主管|部门|高管|结构化|视频|电话|语音|远程|线上|线下|现场|初|复|终|初试|复试|群|第?.{1,2}[轮面次]|[上下]一?轮|(?:phone|video|onsite|technical|first|second|final)(?: round)?)的?$/iu;
const NOT_ROLE = /^(?:未|没|已|更多|其[他它]|多个|的|该|此|本|这个|以下|相关|上述|贵司|我司|我们|一次|在线|本次|线上|this|that|your)|公司$|员工$|^(?:正式|试用)|^(?:一员|成员|伙伴|同事)$|(?:面试|笔试|测评)$/iu;

function roleIn(text: string, companyName: string | undefined): string | undefined {
  for (const pattern of ROLES) {
    let name = pattern.exec(text)?.[1]?.split(/岗位|职位/u)[0]!.trim() ?? "";
    if (companyName && name.startsWith(companyName)) name = name.slice(companyName.length).replace(/^(?:公司|集团)?的?/u, "").trim();
    if ([...name].length >= 2 && !NOT_ROLE.test(name) && !INTERVIEW_WORDS.test(name)) return name;
  }
  return undefined;
}

function clean(value: string): string {
  const name = value.replace(TEAM, "").trim();
  return [...name].length >= 2 && !PLATFORM.test(name) && !PLATFORM.test(value.trim()) && !NO_NAME.test(name) ? name : "";
}
