/** The conversation itself: what it says about failed, cut-off and repeated runs. */
export const chatMessages: Record<string, string> = {
  "还没有简历。先生成一份，再回来引用。": "No resumes yet. Create one first, then refer to it here.",
  "没有完成": "Not done",
  "编辑后重发": "Edit and send again",
  "Coolto 重启后不保留附件“{name}”，请重新添加":
    "“{name}” is not kept after a restart. Add it again",
  "确认前请注意": "Before you confirm",
  "打开 AI 设置": "Open AI settings",
  "上次的回答没有完成，Coolto 可能在途中关闭了。可以继续完成，或重新开始。":
    "The last answer was not finished. Coolto may have been closed in the middle of it. You can continue, or start over.",
  "Coolto 重新启动后，等你确认的那张卡片已经失效，没有执行任何操作。选择“继续完成”，Agent 会重新准备一份给你确认。":
    "The card that was waiting for you expired when Coolto restarted, and nothing was done. Choose “Continue” and the agent prepares a new one for you to confirm.",
  "请看这份附件：如果是我的经历材料，就整理进经历仓库；如果是岗位描述，就帮我保存这个岗位。":
    "Please look at this attachment. If it is about my experience, add it to my experience library. If it is a job description, save the job for me.",
  "这里只能打开 https 开头的链接，可以复制后自己到浏览器里打开":
    "Only links that start with https can be opened from here. Copy the link and open it in your browser yourself.",
};
