/** Which column of a table holds what, told on this computer from its headings or its cells. */
import { parseSheetMoment } from "./dates.js";
import { guessColumns } from "./guess.js";

export const SHEET_FIELDS = [
  "company", "role", "appliedAt", "status", "channel", "link", "location", "contact", "referralCode", "interviewAt", "salary", "note",
] as const;
export type SheetField = (typeof SHEET_FIELDS)[number];
export type SheetColumn = SheetField | "";

/** Also the headings of an exported file, Chinese first. */
export const SHEET_HEADINGS: Record<SheetField, readonly [string, string]> = {
  company: ["公司", "Company"], role: ["岗位", "Role"], appliedAt: ["投递日期", "Applied on"], status: ["状态", "Status"],
  channel: ["渠道", "Channel"], link: ["链接", "Link"], location: ["地点", "Location"], contact: ["联系人", "Contact"],
  referralCode: ["内推码", "Referral code"], interviewAt: ["面试时间", "Interview time"], note: ["备注", "Notes"],
  salary: ["薪资", "Salary"],
};

/** In this order: "面试时间" is not the day of applying, "公司名称" is not a role. */
const NAMES: ReadonlyArray<readonly [SheetField, RegExp]> = [
  ["interviewAt", /(面试|笔试|[一二三]面).{0,3}(时间|日期)|^(一面|二面|面试)$|interview/u],
  ["referralCode", /内推码|推荐码|内推.?code|referral ?code/u],
  ["link", /链接|网址|网申地址|url|link|website|官网/u],
  ["appliedAt", /哪天投|什么时候投|投递(时间|日期)?$|投递(时间|日期)|申请(时间|日期)|^(日期|时间)$|applied|^(?!.*(updat|post|due|deadline|reply|start|offer|interview)).*date/u],
  ["status", /^(?!.*(日期|时间|date)).*(状态|进度|进展|阶段|结果|啥情况|什么情况|咋样|status|stage|progress|result)/u],
  ["channel", /渠道|来源|投递方式|途径|哪投的|哪里投|在哪投|channel|source|via|method/u],
  ["company", /^(?!.*(规模|性质|类型|类别|行业|地点|地址|城市|size|type|location|industry)).*(公司|企业|单位|厂|company|employer|organi[sz]ation)/u],
  ["role", /岗位|职位|职务|岗$|role|position|title|job/u],
  ["location", /地点|城市|base|地区|location|city/u],
  ["contact", /联系人|联系方式|hr(?!.{0,2}面)|对接人|内推人|contact|recruiter/u],
  ["salary", /^(?!.*(期望|意向|目前|当前|现在|现有|expect|desired|current)).*(薪资|薪酬|薪水|工资|待遇|月薪|年薪|总包|salary|compensation|^pay$)/u],
  ["note", /备注|说明|笔记|记录|note|comment|remark/u],
];

export function headingField(cell: string): SheetField | undefined {
  const value = cell.normalize("NFKC").trim().toLowerCase();
  if (!value || value.length > 30) return undefined;
  return NAMES.find(([, pattern]) => pattern.test(value))?.[0];
}

export interface SheetTable {
  columns: SheetColumn[];
  /** The headings as written; empty when the first row is already a record. */
  headings: string[];
  rows: string[][];
  /** Columns told from their cells alone, for the user to check. */
  guessed: number[];
}

export function readTable(cells: readonly (readonly string[])[], now = new Date()): SheetTable {
  const width = Math.max(0, ...cells.map((row) => row.length));
  const full = cells.map((row) => Array.from({ length: width }, (_, at) => row[at] ?? ""));
  const first = full[0] ?? [];
  const named = first.map(headingField);
  const known = named.filter(Boolean);
  const headed = !first.some((value) => isRecordCell(value, now)) &&
    (known.length >= 2 || (known.length === 1 && (width === 1 || known[0] === "company"))
      || looksLikeHeadings(first, full.slice(1), now));
  const used = new Set<SheetField>();
  const fixed = named.map((field): SheetColumn => {
    // Several columns may add to the notes; any other field comes from one column.
    if (!headed || !field || (field !== "note" && used.has(field))) return "";
    used.add(field);
    return field;
  });
  const rows = headed ? full.slice(1) : full;
  // A second column of a kind that is named already is kept with the notes; the user picks.
  const columns = guessColumns(rows, fixed, now, headed ? first : undefined)
    .map((column, at) => headed && named[at] && !fixed[at] ? "note" as const : column);
  return {
    columns, headings: headed ? first : [], rows,
    guessed: columns.flatMap((column, at) => column && !fixed[at] ? [at] : []),
  };
}

/** A date, a link, a status or a full company name is something written down, not a heading. */
function isRecordCell(value: string, now: Date): boolean {
  const text = value.trim();
  return Boolean(parseSheetMoment(text, now)) || /^(https?:\/\/|www\.)\S+$/iu.test(text)
    || /^(已投递?|已申请|面试中|筛选中|笔试中|已拒绝?|无回应)$/u.test(text) || /(有限|科技)公司$/u.test(text);
}

/** The first row names the columns in words of its own: the rows below hold dates or links, it does not. */
function looksLikeHeadings(first: readonly string[], rest: string[][], now: Date): boolean {
  if (!rest.length || first.some((value) => value.length > 30)) return false;
  return first.some((value, at) => value.trim() &&
    rest.filter((row) => isRecordCell(row[at]!, now)).length >= Math.max(2, rest.length * 0.6));
}
