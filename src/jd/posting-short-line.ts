/**
 * One line of a chat or a recruiter's message that names a job in passing: "深圳 飞鸟云 资深后端开发
 * 40-55K", "微光科技 招 后端架构师，base上海". A word nothing explains is never taken for the employer.
 */
import { splitHiring } from "./posting-employer.js";
import { englishPlace } from "./posting-place-en.js";
import { isRoleName, namesPay, factsOf, withoutFacts, ZH_PLACES } from "./posting-vocabulary.js";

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
const TAGS = /(?:[【\[（(]\s*(?:内推|急招|急聘|诚聘|直招|热招|社招|校招|高薪|新增?)[^】\]）)]{0,6}[】\]）)]|^(?:转发|内推|急招|急聘|hi [\p{L}]+,?)\s*[:：!！])/giu;
const LINK = /https?:\/\/[^\s<>"'，。；）)】]+/iu;
const CODE = /(?<![\p{L}\p{N}])(?:JD|REQ|R)[-#]?\d{3,}(?![\p{N}])|(?:职位|岗位)?编号\s*[:：]?\s*[A-Za-z0-9-]{3,}/iu;
/** Lines that label their value are read as such elsewhere. */
const LABELLED = /^(?:(?:招聘)?(?:公司|企业)(?:名称)?|(?:招聘)?(?:岗位|职位)(?:名称)?|(?:工作)?(?:地点|城市|地址)|薪[资酬](?:范围|待遇)?|链接|要求|职责)\s*[:：]/u;
const HIRING = /(?:正在|现|公开)?(?:诚聘|急聘|招聘|招募|诚招|急招|招(?![商标投募待租行采聘]|生(?!产)))/u;
/** Says nothing about who hires. */
const FILLER = /^(?:base|坐标|链接|link|急|诚|感兴趣.*|有兴趣.*|有意.*|欢迎.*|我们在找人|在招|热招|速来|滴滴我|私聊.*|dm me|.*[吗呢哦啊呀]|.*(?:双休|单休|五险|一金|公积金|福利|弹性|包吃|期权|年终|补贴|待遇|经验|学历|优先|不限|以上).*)$/iu;
const NOBODY = /^(?:.*(?:某|知名|头部|朋友|我们|我司|本公司|贵公司|客户|团队|部门|猎头|人力资源)|公司|大厂|小厂|外企|国企|民企|央企|合资)/u;
/** Words of the work: a name made of nothing else is a team or a field, not an employer. */
const WORK = /云原生|大数据|人工智能|互联网|基础架构|音视频|嵌入式|客户端|服务端|后端|前端|全栈|算法|测试|开发|运维|数据|安全|支付|电商|风控|营销|广告|搜索|推荐|存储|网关|平台|中台|业务|交易|金融|游戏|汽车|医疗|教育|高级|资深|初级|中级|校招|社招|实习|远程|原生|云|大|海外|国际|java|golang|go|python|c\+\+|ai|web|ios|android/giu;
const EMPLOYER_END = /(?:公司|科技|网络|软件|信息|智能|传媒|文化|银行|证券|资本|集团|数科)$/u;

export function withoutMarker(line: string): string { return line.replace(MARKER, ""); }
export function hasMarker(line: string): boolean { return MARKER.test(line); }

export function readShortLine(line: string): ShortLine | undefined {
  if (line.length > 160) return undefined;
  const link = LINK.exec(line)?.[0];
  let text = withoutMarker(line.replace(LINK, " ").trim()).replace(TAGS, " ").trim();
  const code = CODE.exec(text)?.[0];
  if (code) text = text.replace(code, " ").trim();
  // The headline of a recruiting article names no single job.
  if (/(?:招聘|招募)(?:公告|启事|简章|正式启动)?\s*$/u.test(text)) return undefined;
  if (!text || text.length > 90 || LABELLED.test(text) || /。.{8,}/u.test(text)) return undefined;
  const pay = namesPay(text) ? factsOf(text).find(namesPay)?.trim() : undefined;
  const found = /\p{Script=Han}/u.test(text) ? readChinese(text, Boolean(pay)) : readEnglish(text);
  if (!found) return undefined;
  return { ...found, ...(pay ? { pay } : {}), ...(link ? { link } : {}), ...(code ? { code } : {}) };
}

function readChinese(text: string, hasPay: boolean): ShortLine | undefined {
  const place = /(?:base|坐标)\s*[:：在]?\s*(\p{Script=Han}{2,6}?)(?![\p{Script=Han}])/iu.exec(text)?.[1]
    ?? ZH_PLACES.exec(text)?.[0] ?? (/远程/u.test(text) ? "远程" : undefined);
  // "招" divides who hires from whom is looked for.
  const said = HIRING.exec(text);
  const before = said ? text.slice(0, said.index) : "";
  const rest = said ? `${before} ${text.slice(said.index + said[0].length)}` : text;
  const words = rest.replace(/(?:base|坐标)\s*[:：在]?\s*/giu, " ")
    .split(/[\s，,；;｜|、。！!？?：:@~]+|[-–—]\s+|\s+[-–—]|(?<=\p{Script=Han})[-–—]|[-–—](?=\p{Script=Han})/u)
    .map((word) => withoutFacts(word.replace(/(?:[一二两三四五六七八九十\d]+|若干)\s*[名人]$/u, "")))
    .filter((word) => word && word !== "远程" && !FILLER.test(word));
  const at = words.findIndex((word) => isRoleName(word) && word.length >= 4);
  if (at < 0 || /^(?:我|在找|找|有|要|帮|这|那|一个|个)/u.test(words[at]!) || words.some((word, index) => index !== at && isRoleName(word) && word.length >= 4)) return undefined;
  // A field before the role is part of its name: "大数据 开发工程师".
  let from = at;
  while (from > 0 && !words[from - 1]!.replace(WORK, "").trim()) from -= 1;
  const role = words.slice(from, at + 1).join(" ");
  const others = words.filter((_word, index) => index < from || index > at)
    .filter((word) => word !== place && word.replace(WORK, "").trim() && !NOBODY.test(word));
  if (others.length > 1 && others.join("").length > 12) return undefined;
  const [name] = others;
  const stated = name && others.length === 1 && name.length >= 2 && name.length <= 16 && !/[\d的了是吗有个做]/u.test(name)
    && (EMPLOYER_END.test(name) || before.includes(name) || (words[from - 1] === name && (hasPay || Boolean(place))));
  return { role, ...(stated ? { employer: name } : {}), ...(place ? { place } : {}) };
}

function readEnglish(text: string): ShortLine | undefined {
  const parts = text.split(/\s*[|｜·•]\s*|\s+[-–—]\s+/u).map((part) => part.trim()).filter(Boolean);
  const [first = ""] = parts;
  const hiring = /^(\p{Lu}[\p{L}\p{N}&.'’ ]{1,40}?) (?:is )?hiring (?:an? )?(\p{Lu}[^.!|]{2,60}?)(?: in (\p{Lu}[\p{L} ,]{1,30}?))?(?:[.!].*)?$/u.exec(first);
  const said = hiring ? { employer: hiring[1]!, role: hiring[2]! } : splitHiring(first);
  const role = said?.role ?? parts.map((part) => withoutFacts(part)).find(isRoleName);
  if (!role || !isRoleName(role)) return undefined;
  const place = hiring?.[3] ?? parts.slice(1).map((part) => /^remote$/iu.test(part) ? part : englishPlace(part)).find(Boolean);
  return { role, ...(said?.employer ? { employer: said.employer } : {}), ...(place ? { place } : {}) };
}
