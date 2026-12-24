export type HostLanguage = "zh-CN" | "en-US";

let language: HostLanguage = "zh-CN";
const listeners = new Set<() => void>();

/** Chinese for every Chinese system, English for all others: the app has these two. */
export function systemLanguage(locale: string): HostLanguage {
  return /^zh\b/iu.test(locale) ? "zh-CN" : "en-US";
}

export function hostLanguage(): HostLanguage {
  return language;
}

/** The window reports its language; until then the language of the computer counts. */
export function setHostLanguage(next: HostLanguage): void {
  if (next === language) return;
  language = next;
  for (const listener of listeners) listener();
}

export function onHostLanguageChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Text for what the system draws: tray, native dialogs, file pickers and notifications. */
export function hostText(source: string): string {
  return language === "en-US" ? ENGLISH[source] ?? source : source;
}

const ENGLISH: Record<string, string> = {
  "显示主窗口": "Show main window",
  "看岗位": "Job",
  "匹配经历": "Match experiences",
  "写简历": "Resume",
  "退出 Coolto": "Quit Coolto",
  "关于 Coolto": "About Coolto",
  "隐藏 Coolto": "Hide Coolto",
  "求职提醒": "Job search reminder",
  "错过的求职提醒": "Missed job search reminder",
  "另有 {count} 条提醒也已到期，可以在「今天」里查看": "{count} more reminders are due. See them under Today.",
  "有一步要你确认": "A step needs your confirmation",
  "有一步要你来做": "A step needs you to take over",
  "有个问题要你回答": "A question needs your answer",
  "后台任务完成了": "Background task finished",
  "后台任务结束了，有一部分没做完": "Background task ended with some parts not done",
  "后台任务没有做完": "Background task did not finish",
  "本地自动保存失败": "Automatic saving failed",
  "还有修改尚未保存": "There are unsaved changes",
  "最近的简历修改没有成功保存到本机，直接关闭窗口可能丢失内容":
    "The latest resume changes were not saved on this computer. They may be lost if you close the window now.",
  "最近的简历修改没有成功保存到本机，直接退出可能丢失内容":
    "The latest resume changes were not saved on this computer. They may be lost if you quit now.",
  "是否先把当前简历修改保存到本机再关闭窗口？":
    "Save the current resume changes on this computer before closing the window?",
  "是否先把当前简历修改保存到本机再退出？":
    "Save the current resume changes on this computer before quitting?",
  "建议返回应用重试；也可以仅保留最后一次成功保存的本地草稿":
    "Go back to the app and try again, or keep only the last draft that was saved.",
  "简历库保存和 PDF 导出不影响本地自动草稿":
    "Saving to the resume library and exporting a PDF do not change this draft.",
  "保存本地草稿并关闭到托盘": "Save draft and close to tray",
  "保留上次本地草稿并关闭到托盘": "Keep last saved draft and close to tray",
  "保存本地草稿并退出": "Save draft and quit",
  "保留上次本地草稿并退出": "Keep last saved draft and quit",
  "关闭窗口后，Coolto 会留在系统托盘": "Coolto stays in the system tray after you close the window",
  "提醒和正在运行的任务会继续，点击托盘图标可以重新打开。这个选择会记住，可以在“设置 → 通用”里更改。":
    "Reminders and running tasks continue. Click the tray icon to open Coolto again. Your choice is remembered; change it under Settings → General.",
  "留在托盘": "Keep in tray",
  "Coolto 的界面连续停止工作": "The Coolto window stopped working again",
  "已保存的数据不受影响。可以重新载入界面；如果再次出现，请退出后重新打开 Coolto。":
    "Your saved data is not affected. You can reload the window. If this happens again, quit and reopen Coolto.",
  "重新载入": "Reload",
  "取消": "Cancel",
  "导出": "Export",
  "导出简历 PDF": "Export resume PDF",
  "导出 Coolto 数据": "Export Coolto data",
  "导出投递记录": "Export applications",
  "投递记录": "applications",
  "选择 Coolto 导出文件": "Choose a Coolto export file",
  "打开": "Open",
  "另存原文件": "Save a copy of the original file",
  "保存": "Save",
  "选择材料文件": "Choose material files",
  "选择经历材料": "Choose experience material",
  "文档材料": "Documents",
  "保存日历文件": "Save calendar file",
  "日历文件": "Calendar file",
  "保存用户原始简历用于投递": "Choose your own resume file for applications",
  "简历文件": "Resume files",
  "允许的文件": "Allowed files",
  "所有文件": "All files",
  "Coolto 浏览器": "Coolto Browser",
  "分析这个岗位": "Analyze this job",
  "在对话里使用这个页面": "Use this page in the chat",
  // The test page of the guided tour.
  "Coolto 示例申请": "Coolto sample application",
  "Coolto-示例岗位简历": "Coolto-sample-resume",
  "Nova Labs · 数据分析师": "Nova Labs · Data Analyst",
  "Coolto 本地示例申请页，不会连接或提交到任何外部网站。":
    "A sample application page on this computer. It does not connect or submit to any website.",
  "姓名": "Full name",
  "林小满（示例）": "Lin Xiaoman (sample)",
  "简历联系邮箱": "Contact email",
  "所在地": "Location",
  "测试简历": "Sample resume",
  "填写后，请在页面上逐项接受或拒绝。": "Accept or reject each filled field on the page.",
};
