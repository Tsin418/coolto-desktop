/** The conversation itself: what it says about failed, cut-off and repeated runs. */
export const chatMessages: Record<string, string> = {
  "你说：": "You said:",
  "Coolto 回答：": "Coolto answered:",
  "对话标题": "Conversation title",
  "回答完成。": "The answer is ready.",
  "需要你确认：{title}": "Waiting for your confirmation: {title}",
  "还没有简历。先生成一份，再回来引用。": "No resumes yet. Create one first, then refer to it here.",
  "搜索对话": "Search chats",
  "搜索标题或聊天内容": "Search titles and messages",
  "没有找到包含“{query}”的对话": "No chat contains “{query}”",
  "搜索没有完成，请再试一次": "The search did not finish. Try again.",
  "没有完成": "Not done",
  "编辑后重发": "Edit and send again",
  "一条消息只能带一个文件，这次只附上了“{name}”。其余的请在发送后再添加。":
    "A message carries one file. Only “{name}” was attached this time. Add the others after sending.",
  "Coolto 重启后不保留附件“{name}”，请重新添加":
    "“{name}” is not kept after a restart. Add it again",
  "确认前请注意": "Before you confirm",
  "打开 AI 设置": "Open AI settings",
  "上次的回答没有完成，Coolto 可能在途中关闭了。可以继续完成，或重新开始。":
    "The last answer was not finished. Coolto may have been closed in the middle of it. You can continue, or start over.",
  "Coolto 重新启动后，等你确认的那张卡片已经失效，没有执行任何操作。选择“继续完成”，Agent 会重新准备一份给你确认。":
    "The card that was waiting for you expired when Coolto restarted, and nothing was done. Choose “Continue” and the agent prepares a new one for you to confirm.",
  "你接受那张卡片之后 Coolto 就关闭了，这一步可能已经完成。请先看看内容是否已经保存，再决定要不要继续。":
    "Coolto closed right after you accepted that card, so the step may already be done. Check whether the content was saved before you continue.",
  "请看这份附件：如果是我的经历材料，就整理进经历仓库；如果是岗位描述，就帮我保存这个岗位。":
    "Please look at this attachment. If it is about my experience, add it to my experience library. If it is a job description, save the job for me.",
  "这条回答没有写完，模型服务中途停止了。": "This answer is incomplete. The model service stopped while writing it.",
  "这条回答达到了模型一次能写的长度上限，没有写完。发送“继续”可以接着写。":
    "This answer was cut off because the model reached the most it can write at once. Send “continue” to get the rest.",
  "这里只能打开 https 开头的链接，可以复制后自己到浏览器里打开":
    "Only links that start with https can be opened from here. Copy the link and open it in your browser yourself.",
};
