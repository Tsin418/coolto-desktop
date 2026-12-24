/** Which column of a table holds what, told on this computer from its headings or its cells. */
import { findCity } from "../../job-search/cities.js";
import { parseSheetMoment } from "./dates.js";
import { sheetMethod, sheetStatus } from "./words.js";

export const SHEET_FIELDS = [
  "company", "role", "appliedAt", "status", "channel", "link", "location", "contact", "referralCode", "interviewAt", "note",
] as const;
export type SheetField = (typeof SHEET_FIELDS)[number];
export type SheetColumn = SheetField | "";

/** Also the headings of an exported file, Chinese first. */
export const SHEET_HEADINGS: Record<SheetField, readonly [string, string]> = {
  company: ["公司", "Company"], role: ["岗位", "Role"], appliedAt: ["投递日期", "Applied on"], status: ["状态", "Status"],
  channel: ["渠道", "Channel"], link: ["链接", "Link"], location: ["地点", "Location"], contact: ["联系人", "Contact"],
  referralCode: ["内推码", "Referral code"], interviewAt: ["面试时间", "Interview time"], note: ["备注", "Notes"],
};

/** In this order: "面试时间" is not the day of applying, "公司名称" is not a role. */
const NAMES: ReadonlyArray<readonly [SheetField, RegExp]> = [
  ["interviewAt", /(面试|笔试|[一二三]面).{0,3}(时间|日期)|^(一面|二面|面试)$|interview/u],
  ["referralCode", /内推码|推荐码|内推.?code|referral ?code/u],
  ["link", /链接|网址|网申地址|url|link|website|官网/u],
  ["appliedAt", /投递(时间|日期)?$|投递(时间|日期)|申请(时间|日期)|^(日期|时间)$|applied|date/u],
  ["status", /状态|进度|进展|阶段|结果|status|stage|progress|result/u],
  ["channel", /渠道|来源|投递方式|途径|channel|source|via|method/u],
  ["company", /公司|企业|单位|厂|company|employer|organi[sz]ation/u],
  ["role", /岗位|职位|职务|岗$|role|position|title|job/u],
  ["location", /地点|城市|base|地区|location|city/u],
  ["contact", /联系人|联系方式|hr|对接人|内推人|contact|recruiter/u],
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
}

export function readTable(cells: readonly (readonly string[])[], now = new Date()): SheetTable {
  const width = Math.max(0, ...cells.map((row) => row.length));
  const full = cells.map((row) => Array.from({ length: width }, (_, at) => row[at] ?? ""));
  const first = full[0] ?? [];
  const named = first.map(headingField);
  const known = named.filter(Boolean);
  if (known.length >= 2 || (known.length === 1 && (width === 1 || known[0] === "company"))) {
    const used = new Set<SheetField>();
    const columns = named.map((field): SheetColumn => {
      // Several columns may add to the notes; any other field comes from one column.
      if (!field || (field !== "note" && used.has(field))) return "";
      used.add(field);
      return field;
    });
    return { columns, headings: first, rows: full.slice(1) };
  }
  return { columns: guessColumns(full, width, now), headings: [], rows: full };
}

const ROLE = /工程师|经理|实习|开发|运营|设计|产品|专员|分析|算法|测试|顾问|助理|管培|岗|engineer|manager|intern|developer|analyst|designer/iu;
const COMPANY = /公司|集团|科技|银行|证券|网络|信息|有限|研究院|inc\.?$|ltd\.?$|llc|corp/iu;

function guessColumns(rows: string[][], width: number, now: Date): SheetColumn[] {
  const sample = rows.slice(0, 50);
  const columns: SheetColumn[] = Array.from({ length: width }, () => "");
  const filled = columns.map((_, at) => sample.map((row) => row[at]!.trim()).filter(Boolean));
  const share = (at: number, test: (value: string) => boolean) =>
    filled[at]!.length ? filled[at]!.filter(test).length / filled[at]!.length : 0;
  const take = (field: SheetField, test: (value: string) => boolean, least = 0.6) => {
    if (columns.includes(field)) return;
    let best = -1;
    let score = least;
    columns.forEach((column, at) => {
      if (!column && share(at, test) >= score && (best < 0 || share(at, test) > score)) { best = at; score = share(at, test); }
    });
    if (best >= 0) columns[best] = field;
  };
  const moment = (value: string) => parseSheetMoment(value, now);
  take("link", (value) => /^(https?:\/\/|www\.)\S+$/iu.test(value));
  take("interviewAt", (value) => Boolean(moment(value)?.time));
  take("appliedAt", (value) => Boolean(moment(value)));
  if (columns.includes("interviewAt") && !columns.includes("appliedAt")) {
    const at = columns.indexOf("interviewAt");
    if (share(at, (value) => (moment(value)?.time?.hour ?? 0) === 0) > 0.5) columns[at] = "appliedAt";
  }
  take("status", (value) => value.length <= 12 && Boolean(sheetStatus(value)) && !ROLE.test(value));
  take("channel", (value) => value.length <= 12 && Boolean(sheetMethod(value)));
  take("location", (value) => value.length <= 12 && Boolean(findCity(value)), 0.6);
  take("role", (value) => ROLE.test(value), 0.5);
  take("company", (value) => COMPANY.test(value), 0.5);
  // Most people write the company first and the role after it.
  const words = () => columns.findIndex((column, at) => !column && filled[at]!.length > 0 &&
    share(at, (value) => value.length <= 40 && !/^[\d\W]+$/u.test(value)) >= 0.6);
  for (const field of ["company", "role"] as const) {
    if (!columns.includes(field) && words() >= 0) columns[words()] = field;
  }
  columns.forEach((column, at) => {
    if (!column && share(at, (value) => value.length > 12) > 0.3) columns[at] = "note";
  });
  return columns;
}
