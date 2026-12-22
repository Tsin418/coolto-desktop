import type { AgentMessage } from "@earendil-works/pi-agent-core";

import type {
  OnboardingAction,
  OnboardingLocale,
} from "../../shared/types.js";

const INTRO = [
  "欢迎使用 Coolto。",
  "",
  "这是一段几分钟的引导，以后可以在「设置 → 帮助与反馈」里再看一遍。接下来会使用完全虚构的联系方式、经历、JD、简历和投递记录，带你在 App 里走完整个流程。",
  "",
  "你不需要输入任何文字；每一步只需确认继续。示例不会混进你自己的数据，结束后会清理；这条引导对话会保留，方便回看。",
].join("\n");

const SCRIPTS: Record<OnboardingAction, readonly [string, string]> = {
  accept_sample_profile: [
    "【示例操作】请使用准备好的示例资料，带我体验如何保存经历、根据 JD 生成简历并追踪投递。",
    "示例身份已经准备好：林小满（示例）、+852 5555 0108、demo@coolto.example、Hong Kong。现在进入经历仓库，看看三条示例经历是怎么保存的。",
  ],
  view_sample_experience: [
    "【示例操作】我已经查看了示例经历以及其中保存的职责、方法和成果。",
    "经历单独保存，不属于某一份简历，可以反复使用。接下来进入求职仓库，用 Nova Labs 数据分析师示例岗位准备一份简历。",
  ],
  generate_sample_resume: [
    "【示例操作】请使用示例经历，为 Nova Labs 数据分析师岗位准备测试简历。",
    "示例简历已经准备好。它是预先写好的，没有调用模型。下一步可以用它体验在内置浏览器里填写申请表。",
  ],
  open_browser_demo: [
    "【示例操作】我同意打开本地测试申请页，并填写示例联系方式和测试简历。",
    "内置浏览器已打开。这个页面只在本机；请检查姓名、邮箱、地点和简历文件，逐项接受或拒绝。",
  ],
  finish_browser_demo: [
    "【示例操作】我已经检查并处理了测试页面中的填写结果。",
    "示例投递已经记录。现在进入投递追踪，看看在哪里查看投递状态、面试、笔记和提醒。",
  ],
  view_sample_application: [
    "【示例操作】我已经在投递追踪中查看了刚才的示例投递。",
    "以后你的投递都会显示在这里，可以用看板、时间轴和日历查看。结束后示例数据和临时文件会清理，只保留这条引导对话。",
  ],
};

const EN_INTRO = [
  "Welcome to Coolto.",
  "",
  "This tour takes a few minutes; you can take it again from Settings → Help & feedback. It uses fully fictional contact details, experiences, a JD, a resume and an application record.",
  "",
  "You do not need to type. Samples are kept apart from your own data and removed at the end. This conversation stays available for reference.",
].join("\n");

const EN_SCRIPTS: Record<OnboardingAction, readonly [string, string]> = {
  accept_sample_profile: [
    "[Sample action] Use the prepared sample data to show me how to save experience, create a resume from a JD, and track an application.",
    "The sample identity is ready: Lin Xiaoman (sample), +852 5555 0108, demo@coolto.example, Hong Kong. Next, open the experience library to see how three sample experiences are saved.",
  ],
  view_sample_experience: [
    "[Sample action] I reviewed the saved responsibilities, methods and outcomes.",
    "Experiences are saved on their own, not inside one resume, so you can use them again. Next, prepare a resume for the Nova Labs Data Analyst sample job in the job repository.",
  ],
  generate_sample_resume: [
    "[Sample action] Prepare a sample resume for the Nova Labs Data Analyst role.",
    "The sample resume is ready. It was written in advance; no model was called. Next, use it to fill an application form in the built-in browser.",
  ],
  open_browser_demo: [
    "[Sample action] Open the local test application and fill it with the sample contact details and resume.",
    "The built-in browser is open. The page exists only on this computer. Check the name, email, location and resume, and accept or reject each one.",
  ],
  finish_browser_demo: [
    "[Sample action] I reviewed the test-page fill results.",
    "The sample application is recorded. Next, see in the application tracker where statuses, interviews, notes and reminders live.",
  ],
  view_sample_application: [
    "[Sample action] I reviewed the sample application in the tracker.",
    "Your applications appear here on the board, timeline and calendar. Finishing removes all samples and temporary files and keeps this conversation.",
  ],
};

export function onboardingIntroMessage(
  locale: OnboardingLocale,
  timestamp = Date.now(),
): AgentMessage {
  return assistant(locale === "en-US" ? EN_INTRO : INTRO, timestamp);
}

export function onboardingStepMessages(
  action: OnboardingAction,
  firstTimestamp: number,
  locale: OnboardingLocale,
): AgentMessage[] {
  const [userText, assistantText] = (
    locale === "en-US" ? EN_SCRIPTS : SCRIPTS
  )[action];
  return [
    { role: "user", content: userText, timestamp: firstTimestamp },
    assistant(assistantText, firstTimestamp + 1),
  ] as AgentMessage[];
}

export function onboardingCompletedMessages(
  firstTimestamp: number,
  locale: OnboardingLocale,
): AgentMessage[] {
  if (locale === "en-US") return [
    { role: "user", content: "[Sample action] I understand. Finish the tour.", timestamp: firstTimestamp },
    assistant([
      "The tour is complete and all sample data has been removed.", "",
      "You experienced:",
      "- Saving experience in the experience library",
      "- Preparing a resume from a JD",
      "- Using the built-in browser to assist with form filling",
      "- Viewing progress in application tracking", "",
      "Start by adding your own experience. Upload a resume or supporting document, paste a relevant webpage, or tell Coolto about an experience.",
    ].join("\n"), firstTimestamp + 1),
  ] as AgentMessage[];
  return [
    {
      role: "user",
      content: "【示例操作】我知道了，完成这次体验。",
      timestamp: firstTimestamp,
    },
    assistant([
      "引导已完成，示例数据已清理。",
      "",
      "你已经体验了：",
      "- 在经历仓库保存经历",
      "- 根据 JD 准备岗位简历",
      "- 使用内置浏览器辅助填写",
      "- 在投递追踪中查看进度",
      "",
      "接下来先添加你自己的经历：上传简历或成果文件、粘贴相关网页链接，或者直接告诉 Coolto 一段经历。内容会自动存进经历仓库。",
    ].join("\n"), firstTimestamp + 1),
  ] as AgentMessage[];
}

function assistant(text: string, timestamp: number): AgentMessage {
  return {
    role: "assistant",
    content: [{ type: "text", text }],
    timestamp,
  } as AgentMessage;
}
