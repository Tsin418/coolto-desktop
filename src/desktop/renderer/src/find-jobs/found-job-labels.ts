import type { FoundJobView, JobKind, JobSourceReport } from "../../../shared/types.js";
import { localeCode, translate, translateFormat } from "../i18n/locale.js";

export const jobKindLabels: Record<JobKind, string> = { social: "社招", campus: "校招 / 实习", remote: "远程" };

const DAY = 86_400_000;

/** "今天更新", "3 天前更新", then the date. */
export function updatedLabel(updatedAt: string | null, now = Date.now()): string {
  if (!updatedAt) return translate("没写更新时间");
  const days = Math.floor((startOfDay(now) - startOfDay(Date.parse(updatedAt))) / DAY);
  if (days <= 0) return translate("今天更新");
  if (days <= 30) return translateFormat("{count} 天前更新", { count: days });
  return translateFormat("{date} 更新", { date: new Date(updatedAt).toLocaleDateString(localeCode()) });
}

export function placeLabel(job: FoundJobView): string {
  const place = job.location || translate("没写地点");
  return job.remote && !/remote|远程/iu.test(place) ? `${place} · ${translate("远程")}` : place;
}

export function sourceLabel(job: FoundJobView): string {
  return [job.sourceName, ...job.alsoOn].map(translate).join(", ");
}

export function yearsLabel(years: number): string {
  return years === 0 ? translate("经验不限") : translateFormat("要求 {count} 年以上", { count: years });
}

export interface FitNote { text: string; warning: boolean }

/** Why a job may or may not be the one to apply for, from what is known without a model. */
export function fitNotes(job: FoundJobView, myYears: number | null): FitNote[] {
  const notes: FitNote[] = [];
  const note = (text: string, warning = false) => notes.push({ text, warning });
  if (job.applied) note(translate("这个岗位你已经投过了"), true);
  if (job.match === "title") note(translate("岗位名和你搜的词对得上"));
  if (job.match === "partly") note(translate("岗位名只对得上你搜的词的一部分"), true);
  if (job.match === "text") note(translate("只有内容里提到你搜的词，岗位名不是它"), true);
  if (job.years !== null && myYears !== null && job.years > myYears) {
    note(translateFormat("要求 {count} 年以上经验，你的资料里是 {mine} 年", { count: job.years, mine: myYears }), true);
  } else if (job.years !== null) note(yearsLabel(job.years));
  return notes;
}

/** What a source did, in one short phrase behind its name. */
export function sourceStateLabel(source: JobSourceReport): string {
  if (source.state === "waiting") return translate("正在找…");
  if (source.state === "failed") return translate("没读到");
  if (source.state === "skipped") return translate("没有搜");
  return String(source.kept);
}

function startOfDay(time: number): number { return new Date(time).setHours(0, 0, 0, 0); }
