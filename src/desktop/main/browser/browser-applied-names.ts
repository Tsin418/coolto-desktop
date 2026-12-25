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
const EMPLOYER_END = /(?:公司|集团|科技|网络|软件|信息|数据|智能|电子|传媒|文化|教育|银行|证券|保险|基金|资本|医疗|医药|汽车|能源|物流|游戏|金融|研究院|大学|医院|Inc\.?|Ltd\.?|LLC|Technologies|Labs?)$/u;

export function appliedNames({ title, lines }: Pick<AppliedPage, "title" | "lines">): { companyName?: string; roleName?: string } {
  const partsOf = (text: string) => text.split(DIVIDER).map((part) => part.replace(OF_THE_FORM, " ").replace(/\s+/gu, " ").trim())
    .filter((part) => part.length >= 2 && part.length <= 40 && !SECTION.test(part) && !/[。！？!?：:，,]/u.test(part));
  const [fromTitle, fromHeadings] = [partsOf(title), lines.slice(0, 2).flatMap(partsOf)];
  const all = [...new Set([...fromHeadings, ...fromTitle])];
  const only = (values: string[]) => values.length === 1 ? values[0] : undefined;
  const roleName = only(all.filter((part) => isRoleName(part)));
  const companyName = only(all.filter((part) => !isRoleName(part) && EMPLOYER_END.test(part)));
  return { ...(companyName ? { companyName } : {}), ...(roleName ? { roleName } : {}) };
}
