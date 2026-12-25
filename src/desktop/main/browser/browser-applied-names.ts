/** Company and role to pre-fill a record with, from the title and headings of the form. Unsure stays empty. */
import { isRoleName } from "../../../jd/posting-vocabulary.js";

export interface AppliedPage {
  url: string;
  title: string;
  /** Headings first, as the form page was read. */
  lines: string[];
}

/** Words of the form itself, which name neither. */
const OF_THE_FORM = /网上申请|在线申请|网申表?|申请表|职位申请|投递简历|申请职位|校园招聘|社会招聘|招聘官网|job application|application form|apply (?:for|now)|\bapplication\b|\bapply\b|\bcareers?\b/giu;
/** Section headings of a form, some of which end like the name of a company. */
const SECTION = /^(?:基本|个人|联系|求职|教育|工作|项目|附加|其他|补充|填写|确认)?(?:信息|经历|背景|教育|资料|意向)$/u;
const DIVIDER = /\s*[|｜·•—–丨_]\s*|\s+[-@]\s+/u;
/** Job boards and form vendors put their own name in titles; they are not who one applies to. */
const HOSTS = /前程无忧|智联|猎聘|拉勾|脉脉|牛客|实习僧|应届生|BOSS直聘|北森|大易|\b(?:moka|greenhouse|lever|workday|51job)\b/iu;
/** A field or a question of the form, though it may end like the name of a company. */
const ASKS = /是否|如何|请|您|你|本公司|本单位|填写|上传|作品|最近|当前|所在|推荐/u;
/** A heading alone names the employer only by a full legal name. */
const LEGAL_END = /(?:有限公司|有限责任公司|股份公司|Inc\.?|Ltd\.?|LLC)$/u;
const EMPLOYER_END = /(?:公司|集团|科技|网络|软件|信息|数据|智能|电子|传媒|文化|教育|银行|证券|保险|基金|资本|医疗|医药|汽车|能源|物流|游戏|金融|研究院|大学|医院|Inc\.?|Ltd\.?|LLC|Technologies|Labs?)$/u;

export function appliedNames({ title, lines }: Pick<AppliedPage, "title" | "lines">): { companyName?: string; roleName?: string } {
  const partsOf = (text: string) => text.split(DIVIDER).map((part) => part.replace(OF_THE_FORM, " ").replace(/\s+/gu, " ").trim())
    .filter((part) => part.length >= 2 && part.length <= 40 && !SECTION.test(part) && !/[。！？!?：:，,]/u.test(part));
  const headings = lines.slice(0, 2).map(partsOf);
  const fromTitle = partsOf(title);
  const only = (values: string[]) => { const found = [...new Set(values)]; return found.length === 1 ? found[0] : undefined; };
  const roleName = only([...headings.flat(), ...fromTitle].filter((part) => isRoleName(part)));
  // A heading may be any label or value of the form: it names the employer beside the role, or as a legal name on top.
  const named = headings.flatMap((parts, at) => parts.some((part) => isRoleName(part)) ? parts
    : at === 0 ? parts.filter((part) => LEGAL_END.test(part)) : []);
  const companyName = only([...named, ...fromTitle].map((part) => part.replace(/^at /iu, ""))
    .filter((part) => !isRoleName(part) && EMPLOYER_END.test(part) && !HOSTS.test(part) && !ASKS.test(part)));
  return { ...(companyName ? { companyName } : {}), ...(roleName ? { roleName } : {}) };
}
