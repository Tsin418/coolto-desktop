/**
 * One line of a chat or a recruiter's message that names a job in passing: "深圳 飞鸟云 资深后端开发
 * 40-55K", "微光科技 招 后端架构师，base上海". A word nothing explains is never taken for the employer.
 */
import { isEmployerName, isHirer } from "./employer-words.js";
import { HIRES, joinedEmployer } from "./posting-employer.js";
import { readEnglishLine } from "./posting-short-line-en.js";
import { simplified } from "./posting-traditional.js";
import { factsOf, isRoleName, LEADING_CITY, namesPay, withoutFacts, ZH_PLACES } from "./posting-vocabulary.js";

export interface ShortLine {
  role: string;
  employer?: string;
  place?: string;
  pay?: string;
  link?: string;
  /** A number the recruiter gave the job. */
  code?: string;
}

const MARKER = /^\s*(?:\d{1,2}\s*(?:[、)）]|[.．](?!\d))|[①-⑳]|[（(]\d{1,2}[)）]|[一二三四五六七八九十]{1,3}[、.．]|(?:岗位|职位|机会|job|position|role)\s*[一二三四五六七八九十\d]{1,3}\s*[:：、.．)）]|[•·●▪◆►▶★☆➤*-]|\p{Extended_Pictographic}️?)\s*/iu;
const TAGS = /(?:[【\[（(]\s*(?:内推|急招|急聘|诚聘|直招|热招|社招|校招|高薪|新增?)[^】\]）)]{0,6}[】\]）)]|^(?:转发|帮转|内推|急招|急聘)\s*[:：!！])/giu;
const BOX = /^\s*[【\[]([^【】[\]]{1,24})[】\]]\s*/u;
const LINK = /https?:\/\/[^\s<>"'，。；）)】]+/iu;
const CODE = /(?<![\p{L}\p{N}])(?:JD|REQ|R)[-#]?\d{3,}(?![\p{N}])|(?:职位|岗位)?编号\s*[:：]?\s*[A-Za-z0-9-]{3,}/iu;
/** "45K" is pay beside a role and nowhere else. */
const ONE_FIGURE = /(?<![\p{L}\p{N}.])\d{2,3}\s*[kK](?:\s*(?:以上|起|左右|\+))?(?:\s*[·•*x×]\s*\d{2}\s*薪?)?(?=$|[\s，,。；;|｜·•)）])(?!\s*(?:qps|tps|用户|并发|star|粉|行))/iu;
/** Lines that label their value are read as such elsewhere. */
const LABELLED = /^(?:(?:招聘|所属)?(?:公司|企业)(?:名称)?|(?:招聘)?(?:岗位|职位)(?:名称)?|(?:工作)?(?:地点|城市|地址)|薪[资酬](?:范围|待遇)?|链接|要求|职责)\s*[:：]/u;
/** "视频剪辑师 福州 8-12K（公司：榕树影业）" */
const OWN_COMPANY = /[（(\s，,；;|｜]\s*(?:招聘|所属)?公司\s*[:：]\s*([^\s，,；;|｜（()）]{2,30})[）)]?/u;
/** "2027校招" and "内推" say the same as "招". */
const CAMPAIGN = /(?:(?:20)?\d{2}\s*届?\s*)?(?:校招|社招|春招|秋招|内推|直招)(?!码|链接|邮箱|[人群])/gu;
const HIRING = new RegExp(`(?:都|也|还|正|现)?在?(?:现|公开)?(?:${HIRES})`, "u");
const SEEKING = /(?:想|在|急|诚)?(?:找|寻)(?:一|两|几)?[位名个]?(?=\S)/u;
/** "我是飞鸟云的HR，想和你聊聊资深后端开发的机会": how recruiters open a chat. */
const I_AM = /我是(\p{L}{2,16}?)的?(?:HR(?:BP)?|招聘|人事)(?![\p{L}])/iu;
const ABOUT = /(?:聊聊|聊一下|推荐(?:一个)?|有个|有一个|关于)\s*([^，,。！!]{2,16}?)的?(?:机会|岗位|职位)/u;
const SAID_PLACE = /(?:base|坐标|(?:工作|办公|上班)?(?:地点|地址|城市))\s*[:：在是为]?\s*(\p{Script=Han}{2,8}?)(?![\p{Script=Han}])/iu;
/** Parts of a city that chats write without "区". */
const AREA = "海淀|朝阳|望京|中关村|西二旗|亦庄|国贸|丰台|通州|昌平|大兴|顺义|浦东|张江|陆家嘴|徐汇|漕河泾|静安|闵行|杨浦|长宁|黄浦|普陀|虹口|嘉定|松江|青浦|宝山|临港|南山|福田|宝安|龙岗|龙华|罗湖|前海|光明|坪山|科技园|"
  + "天河|海珠|番禺|黄埔|越秀|白云|珠江新城|滨江|余杭|西湖|萧山|拱墅|未来科技城|光谷|武昌|汉口|江宁|建邺|鼓楼|玄武|高新|天府|武侯|锦江|园区|相城|吴中|雁塔";
const CITY_AREA = new RegExp(`${LEADING_CITY.source}(?:(?:${AREA})|\\p{Script=Han}{2,6}?(?:区|县|镇)\\p{Script=Han}{0,6})$`, "u");
const OF_CITY = /^(\p{Script=Han}{2,4}?)(?:地区|分行|分公司|分部|办事处|周边)$/u;
/** Says nothing about who hires. */
const FILLER = /^(?:链接|link|详情|投递|急|诚|感兴趣.*|有兴趣.*|有意.*|欢迎.*|我们在找人|在招|热招|速来|滴滴我|私聊.*|内推码.*|联系.*|dm me|.*[吗呢哦啊呀]|.*(?:双休|单休|五险|一金|公积金|福利|弹性|包吃|期权|年终|补贴|待遇|经验|学历|优先|不限|以上|加班|入职|提成|底薪).*)$/iu;
/** Words of the work: before a role they are a part of its name. */
const WORK = /云原生|大数据|人工智能|互联网|基础架构|音视频|嵌入式|客户端|服务端|后端|前端|全栈|算法|测试|开发|运维|数据|安全|支付|风控|营销|广告|搜索|推荐|存储|网关|平台|中台|业务|交易|高级|资深|初级|中级|海外|国际|java|golang|go|python|c\+\+|ai|web|ios|android/giu;
/** "熟悉前端开发", "现在在阿里做运营": what one does or knows, not who is wanted. */
export const SKILL = /^(?:(?:我|在找|找|有|要|帮|这|那|一个|个|现在|目前|之前|以前|曾|想|刚|做)|在.{1,10}做|熟悉|熟练|精通|擅长|掌握|了解|具备|负责(?!人)|参与|协助|协同|配合|对接|支持(?!工程师|专员|岗)|独立(?:负责|完成|承担)|能(?!源|效|耗)|会(?!计|展|议|务|员)|热爱|喜欢|做过|从事|主导|推动|\d+\s*年)/u;
/** Whole jobs in two or three words; "开发" and "测试" alone are only the work. */
const SHORT_ROLE = /^(?:会计|出纳|司机|主播|翻译|店长|护士|医生|律师|法务|编辑|编导|前台|文案|策划|秘书|设计师|工程师|程序员|管培生|培训生)$/u;
const LOOSE_ROLE = /^(?:(?:资深|高级|中级|初级|实习)?(?:java|golang|go|python|php|ios|android|安卓|web|ai|大数据|推荐|搜索|广告|视觉|语音|机器学习|深度学习)?(?:前端|后端|后台|全栈|客户端|服务端|算法|架构|产品|设计|爬虫|风控|数仓|数据分析|运维|测试|开发)|\p{Script=Han}{0,4}(?:HRBP|HR|BSE|SRE|CTO|CEO|CFO|COO|DBA|UI|UX|PM|QA|BD))(?:[（(][^()（）]{1,12}[)）])?$/iu;

export function withoutMarker(line: string): string { return line.replace(MARKER, ""); }
export function hasMarker(line: string): boolean { return MARKER.test(line); }

/** The same lines are asked about several times for every key pressed in the box. */
const READ = new Map<string, ShortLine | undefined>();

export function readShortLine(line: string): ShortLine | undefined {
  if (line.length > 240 || !line.trim()) return undefined;
  if (READ.has(line)) return READ.get(line);
  if (READ.size >= 500) READ.clear();
  const read = readLine(line);
  READ.set(line, read);
  return read;
}

function readLine(line: string): ShortLine | undefined {
  const link = LINK.exec(line)?.[0];
  let text = withoutMarker(line.replace(LINK, " ").trim()).replace(TAGS, " ").trim();
  const code = CODE.exec(text)?.[0];
  if (code) text = text.replace(code, " ").trim();
  // The headline of a recruiting article names no single job.
  if (/(?:招聘|招募)(?:公告|启事|简章|正式启动)?\s*$/u.test(text) || LABELLED.test(text) || !text || text.length > 160) return undefined;
  const own = OWN_COMPANY.exec(text);
  if (own) text = text.replace(own[0], " ").trim();
  const pay = (namesPay(text) ? factsOf(text).find(namesPay) : ONE_FIGURE.exec(text)?.[0])?.trim();
  const said = pay && !namesPay(text) ? text.replace(pay, " ") : text;
  const found = /\p{Script=Han}/u.test(text) ? readChinese(said, Boolean(pay)) : readEnglishLine(said, link);
  if (!found) return undefined;
  return { ...found, ...(own ? { employer: own[1]! } : {}), ...(pay ? { pay } : {}), ...(link ? { link } : {}), ...(code ? { code } : {}) };
}

function readChinese(whole: string, hasPay: boolean): ShortLine | undefined {
  const { text: rest, boxed } = unboxed(whole);
  const recruiter = I_AM.exec(rest)?.[1];
  const text = rest.replace(I_AM, " ");
  const place = placeIn(text);
  const clauses = text.split(/[。！？!?；;]/u).filter((clause) => wordsOf(clause.replace(ABOUT, "，$1，")).some((word) => isJob(word, hasPay || Boolean(place))));
  // One sentence of a message names the job; more of them talk about jobs.
  const clause = clauses.length === 1 ? clauses[0]! : clauses.length ? undefined : text;
  if (clause === undefined || (clause.length > 90 && !HIRING.test(clause))) return undefined;
  const plain = clause.replace(ABOUT, "，$1，").replace(CAMPAIGN, "招");
  const said = HIRING.exec(plain) ?? SEEKING.exec(plain);
  const before = said ? wordsOf(plain.slice(0, said.index)) : [];
  const after = said ? wordsOf(plain.slice(said.index + said[0].length)) : [];
  const words = said ? [...before, ...after] : wordsOf(plain);
  const role = roleAmong(words, after, hasPay || Boolean(place));
  if (role === undefined) return undefined;
  const others = words.filter((word) => word !== role.word && word !== place && !FILLER.test(word));
  const employer = only(boxed.filter(isEmployerName)) ?? (recruiter && isHirer(recruiter) ? recruiter : undefined) ?? (role.afterSaid && HIRING.test(plain) ? hirerAmong(before) : undefined)
    ?? only(others.filter(isEmployerName));
  if (role.name === undefined) {
    // "小满金服 风控策略 上海 30-45K": what is left beside a certain employer and its pay is the job.
    const left = others.filter((word) => word !== employer);
    return employer && hasPay && left.length === 1 && /^\p{Script=Han}{3,12}$/u.test(left[0]!) ? { role: left[0]!, employer, ...(place ? { place } : {}) } : undefined;
  }
  // Long remarks around a role are talk about it, not the offer of a job.
  if (!said && others.filter((word) => word !== employer).join("").length > 24) return undefined;
  const joined = employer ? undefined : joinedEmployer(role.name);
  const hirer = employer ?? joined?.employer;
  return { role: joined?.role ?? role.name, ...(hirer ? { employer: hirer } : {}), ...(place ? { place } : {}) };
}

/** "【星河汽车】嵌入式软件工程师", "【飞鸟云春招】…": the brackets at the start, without a role or a place in them. */
function unboxed(whole: string): { text: string; boxed: string[] } {
  const boxed: string[] = [];
  let text = whole;
  for (let found = BOX.exec(text); found; found = BOX.exec(text)) {
    const value = found[1]!.trim();
    const rest = text.slice(found[0].length);
    if (isRoleName(value) || ZH_PLACES.exec(value)?.[0] === value) { text = `${value} ${rest}`; break; }
    boxed.push(value.replace(CAMPAIGN, "").trim());
    text = rest;
  }
  return { text: text.replace(/(?:我司|(?:我们|本)?公司)\s*[（(]([^（）()]{2,20})[)）]/gu, " $1 "), boxed };
}

function wordsOf(whole: string): string[] {
  // "沧海支付/高级Go工程师/杭州/35-50K", but not "UI/UX设计师".
  const text = (whole.match(/[/／]/gu)?.length ?? 0) > 1 ? whole.replace(/[/／]/gu, " ") : whole;
  return text.replace(/(?:base|坐标)\s*[:：在]?\s*/giu, " ")
    .split(/[\s，,；;｜|、。！!？?：:@~]+|(?<=\p{Script=Han})·(?=\p{Script=Han})|[-–—]\s+|\s+[-–—]|(?<=\p{Script=Han})[-–—]|[-–—](?=\p{Script=Han})/u)
    .map((word) => withoutFacts(word.replace(/(?:[一二两三四五六七八九十\d]+|若干)\s*[名人]$/u, "")))
    .filter((word) => word && word !== "远程");
}

function isRole(word: string): boolean { return isRoleName(word) && (word.length >= 4 || SHORT_ROLE.test(simplified(word))); }
function isJob(word: string, stated: boolean): boolean { return isRole(word) || (stated && LOOSE_ROLE.test(word)); }

/** The one job the words name: `undefined` for several, without a name when none is certain. */
function roleAmong(words: readonly string[], after: readonly string[], stated: boolean): { word: string; name: string | undefined; afterSaid: boolean } | undefined {
  const formal = [...new Set(words.filter(isRole))];
  const found = formal.length ? formal : [...new Set(words.filter((word) => LOOSE_ROLE.test(word) && (stated || after[0] === word)))];
  if (found.length > 1 || SKILL.test(found[0] ?? "")) return undefined;
  const [word] = found;
  if (!word) return { word: "", name: undefined, afterSaid: after.length > 0 };
  // A field before the role is part of its name: "大数据 开发工程师".
  const at = words.lastIndexOf(word);
  let from = at;
  while (from > 0 && !words[from - 1]!.replace(WORK, "").trim()) from -= 1;
  return { word, name: words.slice(from, at + 1).join(" "), afterSaid: after.includes(word) };
}

/** Who stands before "招": a name that shows itself, or else the very last word. */
function hirerAmong(before: readonly string[]): string | undefined {
  const named = before.filter(isEmployerName);
  if (named.length) return only(named);
  const last = before.at(-1);
  return last && !isRoleName(last) && isHirer(last) ? last : undefined;
}

function placeIn(text: string): string | undefined {
  const stated = SAID_PLACE.exec(text)?.[1];
  if (stated && LEADING_CITY.test(stated)) return stated;
  const words = wordsOf(text.replace(HIRING, " "));
  return ZH_PLACES.exec(text)?.[0]
    ?? words.find((word) => CITY_AREA.test(word))
    ?? words.map((word) => OF_CITY.exec(word)?.[1]).find((city) => city && LEADING_CITY.exec(city)?.[0] === city)
    ?? (stated && !namesPay(stated) && !/旁|附近|楼|厦|口$|对面|就近/u.test(stated) ? stated : undefined) ?? (/远程/u.test(text) ? "远程" : undefined);
}

function only(names: readonly string[]): string | undefined {
  return new Set(names).size === 1 ? names[0] : undefined;
}
