import {
  ClipboardPaste, FileText, FileUp, FolderOpen, Globe, ListChecks, MessageSquareText, PenLine, Send, Sparkles,
} from "@lucide/vue";

import type { EmptyStateStage } from "./empty-state-stage";

/** What the page around the chat does; the rest of the cards write or send a message. */
export type HomeAction =
  | "connectModel" | "addJob" | "applyJob" | "writeResume" | "recordApplication" | "saveDeliveryResume" | "importExperience"
  | "openLibrary" | "openTracker" | "openBrowser";

export interface Suggestion {
  icon: typeof FileText;
  title: string;
  /** Sent at once. */
  prompt?: string;
  /** The short line and chat name for a long `prompt`. */
  asked?: { line: string; doing: string };
  /** Put into the message box for the user to finish. */
  draft?: string;
  action?: HomeAction;
  primary?: boolean;
}

const pasteJob: Suggestion = { icon: ClipboardPaste, title: "粘贴岗位描述或链接", draft: "请帮我保存一个新的岗位目标：" };
const browse: Suggestion = { icon: Globe, title: "逛招聘网站", action: "openBrowser" };
const useOwnResume: Suggestion = { icon: FileText, title: "只存原件，直接用它投", action: "saveDeliveryResume" };
const importExperience: Suggestion = { icon: FileUp, title: "上传简历，整理成经历", action: "importExperience" };
const record: Suggestion = { icon: PenLine, title: "记录一次投递", action: "recordApplication" };

export const STAGE_SUGGESTIONS: Record<EmptyStateStage, Suggestion[]> = {
  ai_setup: [
    { icon: Sparkles, title: "连接 AI 模型", action: "connectModel", primary: true },
    { ...useOwnResume, title: "存原始简历" },
    { icon: ClipboardPaste, title: "先存岗位", action: "addJob" },
    record,
    browse,
  ],
  experience_intake: [
    { ...importExperience, primary: true },
    useOwnResume,
    {
      icon: MessageSquareText,
      title: "直接告诉我一段经历",
      prompt: "我想先告诉你一段经历，请引导我补充职责、方法、成果和可核验事实，并帮我写进我的经历。",
      asked: { line: "我想告诉你一段经历", doing: "补充经历" },
    },
    pasteJob,
  ],
  general_resume: [
    {
      icon: Sparkles,
      title: "生成通用简历",
      prompt: "请基于我的全部经历生成一份不针对任何岗位的高质量一页通用简历。",
      asked: { line: "写一份通用简历", doing: "写通用简历" },
      primary: true,
    },
    pasteJob,
    useOwnResume,
    { ...importExperience, title: "继续上传经历材料" },
  ],
  job_target: [
    { ...pasteJob, primary: true },
    browse,
    record,
    { icon: ClipboardPaste, title: "自己填一个岗位", action: "addJob" },
  ],
  job_resume: [
    { icon: Sparkles, title: "为“{title}”写一份简历", action: "writeResume", primary: true },
    useOwnResume,
    pasteJob,
    browse,
  ],
  application: [
    { icon: Send, title: "投递“{title}”", action: "applyJob", primary: true },
    pasteJob,
    browse,
    { ...record, title: "已经投了，记录一次" },
  ],
  active_search: [
    pasteJob,
    browse,
    record,
    { icon: ListChecks, title: "查看投递进度", action: "openTracker" },
    { icon: FolderOpen, title: "管理岗位与简历", action: "openLibrary" },
    { icon: MessageSquareText, title: "准备面试问题", prompt: "请根据我的经历和目标岗位，帮我准备面试问题。" },
  ],
};

export const STAGE_COPY: Record<EmptyStateStage, { title: string; description: string }> = {
  ai_setup: {
    title: "从哪一步开始？",
    description: "聊天、整理经历和写简历需要连接 AI 模型。存简历原件、存岗位、记录投递、逛招聘网站现在就能用。",
  },
  experience_intake: {
    title: "先放一份你的简历",
    description: "上传一次，原件能直接投递，个人信息和经历一起整理好。",
  },
  general_resume: {
    title: "经历有了，接下来写简历",
    description: "先生成一份通用简历，或者粘贴一个岗位，为它单独写一份。",
  },
  job_target: {
    title: "接下来选一个岗位",
    description: "把岗位描述或链接粘贴进来，或者到招聘网站上找。",
  },
  job_resume: {
    title: "岗位有了，接下来写简历",
    description: "按你的经历为它写一份，写好就能投递。已经有简历的话，也可以直接用原件。",
  },
  application: {
    title: "可以投递了",
    description: "投递前你会看到要用的简历和要填的内容，提交由你自己点。",
  },
  active_search: { title: "今天想完成什么？", description: "" },
};
