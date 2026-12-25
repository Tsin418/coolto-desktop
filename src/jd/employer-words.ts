/**
 * Whether a short word of a chat line is somebody's name. The word beside a role is just as often a
 * district, a trade or a remark, so a name needs a sign of its own; anything else is left to the user.
 */
import { simplified } from "./posting-traditional.js";

/** Well-known employers whose short names end like any other word. */
const KNOWN = new Set(("阿里 阿里巴巴 腾讯 百度 京东 美团 字节 字节跳动 快手 小米 华为 荣耀 网易 滴滴 拼多多 小红书 哔哩哔哩 b站 bilibili 携程 蚂蚁 微博 知乎 新浪 搜狐 "
  + "联想 比亚迪 蔚来 小鹏 大疆 商汤 旷视 科大讯飞 海康威视 米哈游 得物 唯品会 贝壳 顺丰 菜鸟 美的 格力 海尔 海信 中兴 大华 宁德时代 富士康 特斯拉 微软 谷歌 亚马逊 "
  + "西门子 博世 宝洁 联合利华 欧莱雅 德勤 普华永道 安永 毕马威 埃森哲 中金 中信 shein shopee lazada tiktok oppo vivo tcl byd nvidia amazon google microsoft tesla").split(" "));

const TRADES = "科技|网络|软件|信息|智能|智造|智算|智驾|数科|数据|数位|传媒|文化|教育|银行|证券|保险|基金|资本|投资|医疗|医药|制药|药业|生物|汽车|能源|集团|公司|支付|金服|出行|音乐|游戏|互娱|"
  + "电商|物流|食品|餐饮|酒店|地产|航空|电子|电器|电气|重工|机械|化工|健康|优选|严选|影业|服饰|家居|家电|云|股份|控股|实业|咨询|通信|视觉|机器人|研究院|医院|大学|事务所";
const ENDING = new RegExp(`(?:${TRADES})$`, "u");
/** Words that make a trade or a sort of employer out of an ending: "跨境电商", "上市公司". */
const COMMON = "朋友|同学|客户|知名|头部|龙头|著名|大型|中型|小型|中小|微型|高端|连锁|精品|家族|国有|国资|国营|民营|私营|私立|公立|三甲|外资|合资|独资|日资|美资|德资|港资|台资|韩资|外商|我们|咱们|你们|这边|"
  + "跨国|国际|全球|海外|国内|本地|同城|跨境|外贸|贸易|上市|创业|初创|独角兽|互联网|移动|在线|线上|线下|数字|智慧|传统|新型|新兴|消费|工业|商业|企业|政务|政府|社区|社交|生鲜|内容|直播|兴趣|第三方|聚合|"
  + "跨行|外包|猎头|中介|人力|劳务|人才|招聘|广告|设计|装修|工程|建筑|物业|旅游|旅行|金融|量化|私募|公募|风险|股权|财务|管理|法律|会计|计算机|电脑|手机|网页|办公|地理|卫星|航天|半导体|芯片|集成|汽配|新能源|清洁|光伏|储能|锂电|"
  + "人工|具身|计算|机器|协作|服务|公有|私有|混合|专有|行业|边缘|海量|用户|实时|休闲|二次元|独立|少儿|职业|素质|成人|高等|在职|快消|冷链|供应链|仓储|快递|体育|影视|流行|古典|民用|军用|军工|机场|综合|专科|口腔|眼科|"
  // Parts and products of large employers, beside a role usually the department.
  + "抖音|今日头条|微信|支付宝|淘宝|天猫|钉钉|飞书|高德|闲鱼|"
  + "重点|双一流|普通|百人|千人|万人|科创板|世界|五百|百强|" + TRADES.split("|").filter((word) => word.length > 1).join("|");
const COMMON_WORDS = new RegExp(COMMON, "gu");
const ONLY_COMMON = new RegExp(`^(?:${COMMON}|[某我咱你贵本该大小新老子母总分准多中的在是]|[A-Fa-f]轮|[aA]股)+$`, "u");
const CITY = /^(?:北京|上海|天津|重庆|深圳|广州|杭州|南京|苏州|成都|武汉|西安|长沙|郑州|合肥|厦门|福州|青岛|济南|宁波|无锡|东莞|佛山|珠海|大连|沈阳|香港|台北)市?/u;
/** With these a city alone makes a name: "北京银行". */
const CITY_NAMED = /(?:银行|大学|电气|证券)$/u;

/** Nobody who hires, though it stands right before "招": who says it, when, where or how. */
const NOBODY = new RegExp("大家|各位|小伙伴|兄弟|姐妹|[你您我他她咱谁哪]|这|那|有没|东家|老板|同事|同学|朋友|学长|学姐|师兄|师姐|导师|老师|亲戚|实验室|课题|长期|持续|目前|现在|最近|今年|明年|年前|年后|节后|节前|急|诚|大量|批量|正在|继续|"
  + "还在|仍|一直|校园|社会|暑期|寒假|春季|秋季|全国|全球|海外|国内|某|知名|头部|匿名|保密|客户|猎头|中介|甲方|乙方|外包|外企|国企|央企|民企|私企|日企|德企|美企|大厂|小厂|初创|创业|上市|独角兽|百强|帮|代|求|远程|兼职|双休|高薪|直招|内推|转发|岗位|职位|机会|团队|"
  + "(?:组|部|部门|事业群|中心|地区|边|里|店|处|岗|群|圈|号|好|吗|呢|哈|啊|单位|工厂|学校|招聘|宣讲|正式|官方|今日|本周|[届期批])$", "u");
const NOT_LATIN_NAME = /^(?:HR|HC|JD|AI|IT|BU|TL|PM|QA|UI|UX|Java|Go|Golang|Python|PHP|iOS|Android|React|Vue|Node|Web|Linux|Base|Remote|Hi|Hello|Dear)$/iu;

/** A name that shows it is one: well known, or a word of its own before "科技", "银行", "出行". */
export function isEmployerName(word: string): boolean {
  const name = simplified(word.trim());
  if (KNOWN.has(name.toLowerCase())) return true;
  if (name.length < 3 || name.length > 24 || /[^\p{L}\p{N}（）()·&]/u.test(name)) return false;
  const ending = ENDING.exec(name);
  if (!ending) return false;
  const own = name.slice(0, ending.index);
  return CITY_NAMED.test(name) && CITY.test(own) && !own.replace(CITY, "") || hasOwnWord(own.replace(CITY, ""));
}

/** What is left of a name without words that any employer could use. */
function hasOwnWord(name: string): boolean {
  return [...name.replace(COMMON_WORDS, "")].length >= 2 && !ONLY_COMMON.test(name);
}

/** The word before "招" or "内推" is who hires, unless it is somebody's greeting or a remark. */
export function isHirer(word: string): boolean {
  const name = simplified(word.trim());
  if (isEmployerName(name)) return true;
  if (/\p{Script=Han}/u.test(name)) {
    return name.length >= 3 && name.length <= 12 && !/[^\p{L}\p{N}（）()·&]/u.test(name) && !NOBODY.test(name)
      && (hasOwnWord(name.replace(CITY, "")) || hasOwnWord(name) && CITY_NAMED.test(name));
  }
  return /^\p{Lu}[\p{L}\p{N}.&'’-]{1,20}$/u.test(name) && !NOT_LATIN_NAME.test(name);
}

const ENDING_EN = /\b(?:Inc|Ltd|LLC|GmbH|PLC|Corp|Labs?|Technologies|Technology|Software|Systems|Robotics|Studios?|Bank|Group|Health|Bio|Therapeutics|Capital|Ventures|Partners|Insurance|University|Hospital|Foods|Airlines|Energy|Motors|Networks|Analytics|Games|Media|Solutions|Holdings)\.?$/u;
const COMMON_EN = /^(?:the|a|an|our|your|top|leading|global|local|public|private|digital|mental|data|cloud|investment|research|software|engineering|product|design|customer|sales)\b/iu;

/** An English name shows itself by its last word, or by standing in the address of the job. */
export function isEnglishEmployer(name: string, link = ""): boolean {
  if (!/^\p{Lu}[\p{L}\p{N}&.,'’ -]{1,40}$/u.test(name) || COMMON_EN.test(name)) return false;
  if (ENDING_EN.test(name) && /\s/u.test(name)) return true;
  const [first = ""] = name.toLowerCase().split(/[^\p{L}\p{N}]+/u);
  return first.length >= 4 && link.toLowerCase().split(/[^\p{L}\p{N}]+/u).slice(1).includes(first) && !/^(?:jobs?|careers?|remote|boards|apply)$/u.test(first);
}
