import type { AgentTaskLoopSummary } from "@desktop/types";
import { joinWords, translate, translateFormat } from "../i18n/locale";

/** One line about what a loop works on, already translated. */
export function loopDescription(loop: AgentTaskLoopSummary | null): string {
  switch (loop?.kind) {
    case "resume_job_apply":
      return `${loop.resumeTitle} · ${joinWords(loop.sources) || translate("岗位源未命名")}`;
    case "mail_app_schedule": {
      const directions = loop.directions.map((item) => translate(item === "sent" ? "发件" : "收件"));
      const sources = [
        ...(loop.browserWebmail ? ["Browser Webmail"] : []),
        ...(loop.connections
          ? [translateFormat("{count} 个直连邮箱", { count: loop.connections })] : []),
      ];
      const every = translateFormat("每 {minutes} 分钟", { minutes: loop.pollIntervalMinutes });
      return `${joinWords(directions)} · ${every} · ${joinWords(sources)}`;
    }
    case "application_follow_up":
      return translateFormat("每 {hours} 小时检查 · 当前投递", { hours: loop.checkIntervalHours });
    case "interview_briefing":
      return leadTime(loop.wakeBeforeMinutes);
    case "application_strategy":
      return translateFormat("每 {days} 天复盘 · 全部投递", { days: loop.reviewIntervalDays });
    case "risk_deadline_watch":
      return translateFormat("收件监控 · 每 {minutes} 分钟", { minutes: loop.pollIntervalMinutes });
    default: return "";
  }
}

/** The dialog offers hours and days, so the task says the same. */
function leadTime(minutes: number): string {
  if (minutes % 1_440 === 0) return translateFormat("提前 {days} 天 · 当前面试", { days: minutes / 1_440 });
  if (minutes % 60 === 0) return translateFormat("提前 {hours} 小时 · 当前面试", { hours: minutes / 60 });
  return translateFormat("提前 {minutes} 分钟 · 当前面试", { minutes });
}

/** Name of the loop and the rule that always holds for it. */
export function loopMeta(loop: AgentTaskLoopSummary | null): readonly [string, string] {
  switch (loop?.kind) {
    case "resume_job_apply": return ["自动找岗", "每个岗位提交前单独确认"];
    case "mail_app_schedule": return ["邮件日程", "业务日程写入前逐条确认"];
    case "application_follow_up": return ["投递跟进", "邮件发送始终由你完成"];
    case "interview_briefing": return ["面试简报", "结论必须保留来源"];
    case "application_strategy": return ["策略复盘", "策略调整只提建议，由你确认"];
    case "risk_deadline_watch": return ["风险与截止", "提醒写入前逐条确认"];
    default: return ["AI Native Loop", "范围外动作会被阻止"];
  }
}
