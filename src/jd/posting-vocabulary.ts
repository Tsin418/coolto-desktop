import { simplified } from "./posting-traditional.js";

/** Words every job posting shares: headings, page buttons, short facts, role names and places. */
export type PostingSection = "required" | "preferred" | "other";

/** "container": the whole description; what stands before its own headings is an introduction. */
export type PostingHeading = PostingSection | "container" | "field";

const HEADINGS: ReadonlyArray<readonly [PostingHeading, RegExp]> = [
  ["preferred", /^(?:加分项?|加分条件|优先(?:条件|项|考虑)?|有以下.{0,6}(?:优先|加分)|nice[\s-]to[\s-]haves?|preferred(?: qualifications| skills| experience| requirements)?|bonus(?: points)?(?: if you(?: have)?)?|(?:it'?s )?a plus|desirable|(?:it would be |even )?(?:great|better) if you(?: have)?|extra credit)$/iu],
  ["container", /^(?:(?:岗位|职位|工作)?(?:描述|介绍|详情|信息)|(?:full )?job (?:description|details)|about the (?:job|role|position|opportunity)|关于(?:本|这个|该)?(?:岗位|职位)|(?:the|role|job|position) (?:role|overview|summary))$/iu],
  ["required", /^(?:(?:岗位|职位|任职|入职|工作|能力|技能|基本|硬性|条件|应聘|招聘|核心|主要)?(?:要求|资格|条件|职责|内容|任务)(?:描述|说明)?|(?:岗位|职位|工作)(?:职责|内容)(?:及|与|和)(?:任职)?要求|你(?:需要(?:具备)?|将负责|将会?做什么|要做(?:的事?|什么)|的(?:职责|工作))|(?:我们)?(?:希望|期待)你(?:具备|是|有)?|关于你|(?:key |main |your |job |minimum |basic |required |essential |core )*(?:requirements|responsibilities|qualifications|skills|duties|tasks|experience|education)(?: (?:and|&) (?:requirements|responsibilities|qualifications|skills|duties|experience))?|what you(?:'ll| will) (?:do|bring|need|own|be doing)|in this role,? you(?:'ll| will)|you(?:'ll| will| have| bring)|(?:what|who) (?:we're|we are) (?:looking for|seeking)|(?:what|who) we (?:look for|seek|need|want|expect|require)|this (?:challenge|role|job) is (?:perfect )?for you if(?: you)?|(?:role|position|job) (?:requirements|responsibilities)|what you have|about you|your (?:profile|background)|who you are|must[\s-]haves?|you might be a (?:good|great) fit if(?: you)?)$/iu],
  ["other", /^(?:(?:公司|企业|单位)(?:介绍|简介|福利|信息|基本信息|概况)|工商信息|关于我们|团队(?:介绍|简介|氛围)|(?:薪资|薪酬|员工)?福利(?:待遇)?|薪资(?:待遇|范围|福利)?|薪酬(?:待遇|范围)?|(?:职位|岗位|公司)(?:亮点|诱惑|优势|标签)|我们(?:能)?(?:提供|给你)(?:什么)?|你(?:将|会|能|可以)?(?:得到|获得|收获)(?:什么|的)?|(?:其他|其它|补充)(?:信息|说明)|(?:联系|投递|应聘|报名)方式|(?:面试|招聘|应聘)流程|职位发布者|(?:相似|相关|更多|推荐|热门|其他|在招)(?:职位|岗位)|看过.{0,12}还看了|about (?:us|the (?:company|team|employer))|(?:our |the |employee )?(?:benefits|perks)(?: (?:and|&) (?:benefits|perks|compensation))?|what (?:we|you'll) (?:offer|get)|what's in it for you|why (?:join )?(?:us|[\p{L}\p{N}. ]{2,30})\??|(?:pay|salary|compensation)(?: range| (?:and|&) benefits)?|total rewards|our (?:values|culture|mission|team|benefits)|(?:our )?(?:interview|hiring) process|how to apply|equal (?:employment )?opportunity.*|(?:similar|related|more|other) jobs(?: .{1,30})?|people also viewed|meet the (?:hiring )?team|profile insights)$/iu],
  ["field", /^(?:(?:工作|上班|办公|面试)(?:地点|地址|时间|城市)|职能类别|关键[字词]|(?:职位|岗位)(?:类别|编号|性质| ?id)|所属部门|汇报对象|招聘人数|发布(?:日期|时间)|(?:截止|成立)日期|法定代表人|(?:简历)?投递(?:邮箱)?|简历投递|联系(?:人|电话)|(?:电子)?邮箱|(?:语言|行业|年龄|性别)要求|job type|employment type|work (?:location|setting)|shift(?: and schedule)?|schedule|location|seniority level|job function|industries|pay|department|report(?:s|ing) to)$/iu],
];

const PAGE_BUTTON = /^(?:(?:取消|已|立即|继续|一键|我要|点击|微信|扫码|在线|查看|返回|完善|不)*(?:收藏|举报|分享|沟通|聊一聊|感兴趣|投递|投个?简历|投递简历|申请|申请职位|地图|全部|更多|详情|所有职位|列表|在线简历|登录|注册|展开|收起|在看|点赞|首页)|(?:刚刚|今日|昨日|本周|近期|\d+\s*[日天周月]内)(?:活跃|在线)|招聘中|职位|公司|校园|消息|简历|(?:社会|校园|实习生)招聘|(?:easy )?apply(?: now| for this job| on company (?:web)?site| today)?|saved?|share|print|follow|(?:sign|log) (?:in|up)|(?:report|save|share)(?: this)? job|(?:show|see|view|read) (?:more|less|all)(?: jobs| options)?|back to (?:all )?(?:jobs|search|results)|set (?:job )?alert.*|home)$/iu;

const PAY = "(?:月薪|年薪|薪资|薪酬)?\\s*(?:\\d+(?:\\.\\d+)?\\s*(?:k|w|千|万|元)?\\s*[-–—~至]\\s*\\d+(?:\\.\\d+)?\\s*(?:k|w|千|万|元)(?:\\s*[/每]\\s*[月年天时])?(?:以上)?(?:\\s*[·•・*x×]?\\s*\\d{2}\\s*薪)?|(?:薪资)?面议)";
/** Interns are paid by the day or the hour; an allowance for meals or travel is not the pay. */
const NO_ALLOWANCE = "(?<!(?:餐|餐费|餐饮|饭|房|租房|车|话|交通|住宿|通勤|通讯|加班)(?:补|费|贴|补贴|补助)\\s*[:：]?\\s*)";
const FIGURE = "\\d+(?:\\.\\d+)?(?:\\s*[-–—~至]\\s*\\d+(?:\\.\\d+)?)?";
/** A figure without a word for pay needs its currency: "500/天" may count anything. */
const MONEY = `(?:[¥￥]\\s?${FIGURE}\\s*元?|${FIGURE}\\s*元)`;
const PAY_NAME = "(?:日薪|时薪|实习薪资|实习薪酬|实习工资|实习补贴|薪资|薪酬)\\s*[:：]?\\s*";
const A_TIME = "\\s*(?:[/／]\\s*(?:人[/／])?(?:天|日|小时|时)|每(?:天|日|小时))";
const PAY_BY_TIME = `${NO_ALLOWANCE}(?:${PAY_NAME}(?:${MONEY}|${FIGURE})${A_TIME}|${MONEY}${A_TIME}|(?:日薪|时薪)\\s*[:：]?\\s*(?:${MONEY}|${FIGURE}))`;
const CURRENCY = "(?:(?:HK|NT|US|S|A|C)(?=\\$))?";
const PAY_EN = CURRENCY + "[$£€]\\s?\\d(?:[\\d,.]*\\d)?\\s?k?(?:\\s*(?:[-–—]|to)\\s*" + CURRENCY + "[$£€]?\\s?\\d(?:[\\d,.]*\\d)?\\s?k?)?(?:\\s*(?:/|an?|per)\\s*(?:hour|hr|year|yr|month|week|day|annum))?";
const SPAN = "(?:经验)?\\s*(?:\\d{1,2}\\s*[-–—~至]\\s*\\d{1,2}\\s*年(?:经验)?|\\d{1,2}\\s*年(?:及)?以[上内下]?(?:经验)?|经验不限|不限经验|应届生?|在校[/／]应届)";
const DEGREE = "(?:学历不限|初中|高中|中专|大专|专科|本科|硕士|研究生|博士|mba)(?:及?以上)?(?:学历)?";
const TERMS = "全职|兼职|实习|正式|社招|校招|远程|双休|单休|full[- ]time|part[- ]time|contract|internship|temporary|permanent|hybrid|on[- ]?site|in person";
const COUNT = "招\\s*(?:\\d+|若干)\\s*人|\\d+\\s*[-–]\\s*\\d+\\s*(?:人|岁)|\\d+\\s*人以上|\\d{1,2}[-/.]\\d{1,2}\\s*发布|\\d{1,2}:\\d{2}\\s*发布|(?:刚刚|今日|昨日|本周|\\d+\\s*[日天周月]内)(?:活跃|在线|发布)";
const FACT = new RegExp(`(?<![\\p{L}\\p{N}])(?:${PAY_BY_TIME}|${PAY}|${PAY_EN}|${SPAN}|${DEGREE}|${TERMS}|${COUNT})(?![\\p{L}\\p{N}])`, "giu");
const PAY_FACT = new RegExp(`(?<![\\p{L}\\p{N}])(?:${PAY_BY_TIME}|${PAY}|${PAY_EN})(?![\\p{L}\\p{N}])`, "iu");

const CITY = "(?:北京|上海|天津|重庆|石家庄|太原|呼和浩特|沈阳|长春|哈尔滨|南京|杭州|合肥|福州|南昌|济南|郑州|武汉|长沙|广州|南宁|海口|成都|贵阳|昆明|拉萨|西安|兰州|西宁|银川|乌鲁木齐|香港|澳门|台北|深圳|苏州|无锡|常州|南通|徐州|扬州|宁波|温州|嘉兴|绍兴|金华|厦门|泉州|青岛|烟台|潍坊|大连|珠海|佛山|东莞|惠州|中山|洛阳|唐山|芜湖|赣州|襄阳|宜昌|株洲|桂林|三亚|绵阳)市?";
const DISTRICT = "\\p{Script=Han}{2,6}?(?:新区|开发区|高新区|园区|区|县|镇)";
/** Any other city that says so: "宜宾市", not "连锁超市" or "高级市场经理". */
const NAMED_CITY = "(?!\\p{Script=Han}{1,2}[超上城门股都夜菜集闹黑楼车]市)\\p{Script=Han}{2,3}市(?=$|[^\\p{L}]|\\p{Script=Han}{2,6}?(?:区|县|镇)(?!\\p{Script=Han}))";
const PLACE = `(?:${CITY}|${NAMED_CITY})(?:\\s*[·•\\-–—]?\\s*${DISTRICT}(?![\\p{Script=Han}]))?`;
export const ZH_PLACES = new RegExp(`(?<![\\p{L}\\p{N}])${PLACE}(?:\\s*[/、，,|｜]\\s*${PLACE})*(?![\\p{L}\\p{N}])`, "u");
export const LEADING_CITY = new RegExp(`^${CITY}`, "u");
export const TRAILING_CITY = new RegExp(`${CITY}$`, "u");
export const ZH_BASE_PLACE = new RegExp(`(?:\\bbase\\s*[:：在]?\\s*|坐标\\s*[:：]?\\s*)(${PLACE})`, "iu");
const ALL_PLACES = new RegExp(ZH_PLACES, "gu");

const ZH_ROLE = /(?:师|员|经理|主管|总监|总裁|助理|顾问|专家|科学家|编辑|编导|会计|出纳|法务|律师|销售|客服|运营|策划|文案|翻译|司机|店长|主播|导演|秘书|前台|采购|代表|干事|主任|组长|负责人|开发|测试|运维|医生|护士|实习生|管培生|培训生|合伙人)(?:\s*[（(][^()（）]{1,24}[)）])?$/u;
const EN_ROLE = /\b(?:engineer|developer|programmer|manager|designer|analyst|scientist|specialist|consultant|director|lead|architect|administrator|assistant|associate|coordinator|representative|accountant|auditor|editor|writer|nurse|teacher|tutor|instructor|technician|officer|head of|intern|researcher|recruiter|producer|strategist|planner|advisor|operator|supervisor|executive|president|driver|clerk|buyer|controller|counsel|paralegal|bookkeeper|chef|cashier|marketer|tester)\b/iu;
const EN_SENTENCE = /[.!?:;]$|\b(?:we|you|your|our|us|is|are|will|the|to|as|this|that)\b/iu;

/** A heading without its marks, in one or in two languages ("岗位职责 Responsibilities"). */
export function headingKind(value: string): PostingHeading | undefined {
  const name = value.replace(/’/gu, "'").replace(/^[\s#*【\[「<]+|[\s*】\]」>:：!！]+$/gu, "").trim();
  if (!name || name.length > 60) return undefined;
  const known = (text: string) => HEADINGS.find(([, pattern]) => pattern.test(simplified(text)))?.[0];
  const whole = known(name);
  if (whole || !/\p{Script=Han}/u.test(name) || !/[a-z]/iu.test(name)) return whole;
  const [han, latin] = [/^[\p{Script=Han}]+/u.exec(name)?.[0], /[a-z][a-z' &-]+(?=[)）]?$)/iu.exec(name)?.[0]];
  return han && latin && known(latin.trim()) ? known(han) : undefined;
}

/** A line made of nothing but buttons and links of the page it was copied from. */
export function isPageButton(line: string): boolean {
  const text = simplified(line.trim());
  return PAGE_BUTTON.test(text)
    || text.split(/[\s|｜·]+/u).every((word) => /\p{Script=Han}/u.test(word) && PAGE_BUTTON.test(word));
}

/** Pay, years, degree, contract and headcount, each as it stands alone in a line of short facts. */
export function factsOf(line: string): string[] { return line.match(FACT) ?? []; }
export function namesPay(line: string): boolean { return PAY_FACT.test(line); }

/** What a line says besides short facts and places. */
export function withoutFacts(line: string): string {
  return line.replace(FACT, " ").replace(ALL_PLACES, " ")
    .replace(/[【\[（(]\s*[)）\]】]/gu, " ").replace(/^[\s|｜/·•,，\-–—]+|[\s|｜/·•,，\-–—]+$/gu, "").trim();
}

/** "Improve developer tooling" is a duty: titles do not go on in small letters after such a verb. */
const EN_DUTY = /^(?:Improve|Operate|Build|Maintain|Support|Mentor|Partner|Help|Work|Drive|Own|Manage|Create|Develop|Write|Run|Ship|Collaborate|Coordinate|Assist) [a-z]/u;

/** "Experience building internal tools for developers" asks for something; "Experience Designer" is a job. */
const EN_ASKED = /^(?:Experienced? (?:in|with|building|of|as)|Familiarity with|Proficiency (?:in|with)|Ability to|Knowledge of|Demonstrated|Track record)\b/u;

export function isRoleName(value: string): boolean {
  if (value.length < 2 || value.length > 80 || /[。！？；!?;]/u.test(value)) return false;
  if (/\p{Script=Han}/u.test(value)) {
    const han = simplified(value).replace(/\s+[A-Za-z][A-Za-z /&-]*$/u, "");
    return han.length <= 30 && !/[，,：:]|^(?:工作)?人员$/u.test(han) && ZH_ROLE.test(han);
  }
  return /^(?:[A-Z]|[a-z][A-Z])/u.test(value) && !EN_ASKED.test(value) && value.split(/\s+/u).length <= 10 && EN_ROLE.test(value) && !EN_SENTENCE.test(value) && !EN_DUTY.test(value);
}
