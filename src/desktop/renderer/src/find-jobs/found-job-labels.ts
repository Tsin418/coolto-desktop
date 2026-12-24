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

/** What a source did, in one short phrase behind its name. */
export function sourceStateLabel(source: JobSourceReport): string {
  if (source.state === "waiting") return translate("正在找…");
  if (source.state === "failed") return translate("没读到");
  if (source.state === "skipped") return translate("没有搜");
  return String(source.kept);
}

function startOfDay(time: number): number { return new Date(time).setHours(0, 0, 0, 0); }
