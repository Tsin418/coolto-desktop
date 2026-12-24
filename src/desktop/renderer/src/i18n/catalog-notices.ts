/** Notices the user pastes, progress they tell in the chat, and reminders and notes made there. */
export const noticesMessages: Record<string, string> = {
  "群面": "Group interview",
  "AI 面试": "AI interview",
  "笔试/测评": "Test or assessment",
  // The dialog for a pasted notice
  "粘贴通知": "Paste a message",
  "面试邀请、笔试、录用通知和拒信都可以，邮件、短信、微信消息不限。":
    "Interview invitations, tests, offers and rejections, from an email, a text message or a chat.",
  "通知内容": "Message",
  "例如：【星河科技】您好，邀请您 12 月 28 日 14:00 参加数据分析师岗位的视频面试，会议链接 https://…":
    "For example: Hi, this is Example Ltd. We would like to invite you to a video interview for the Data Analyst role on December 28 at 2:00 PM. Link: https://…",
  "选择 .eml 邮件文件，也可以拖进来": "Choose an .eml email file, or drop it here",
  "交给 Agent 时，内容会发送给你设置的 AI 接口。可以先删掉不想发送的部分。":
    "If the Agent reads it, the text is sent to the AI provider you set up. You can delete parts you do not want to send.",
  "没有认出这是哪种通知，请交给 Agent 来读。": "The kind of message is not clear. Let the Agent read it.",
  "时间没有写清楚，或者不止一个，请交给 Agent 来读。":
    "The time is not clear, or there is more than one. Let the Agent read it.",
  "内容太长，请交给 Agent 来读，或只留下通知本身。": "The text is too long. Let the Agent read it, or keep only the message itself.",
  "通知里不止一轮面试，请交给 Agent 确认是哪一场。":
    "The message names more than one interview round. Let the Agent find out which one is meant.",
  "认出了下面的内容，请对照原文核对。": "This is what was recognized. Compare it with the message.",
  "哪一条投递": "Which application",
  "选一条投递": "Choose an application",
  "还没有记录，添加一条投递": "Not recorded yet, add an application",
  "已更新“{company} · {role}”": "Updated “{company} · {role}”",
  "再贴一条": "Paste another",
  // Why there is nothing to save
  "通知和已经保存的面试对不上，请交给 Agent 确认是哪一场":
    "The message does not match the interviews you saved. Let the Agent find out which one is meant.",
  "「投递与面试」里已经是这个状态，没有需要更新的内容": "Your tracker already says so. There is nothing to update.",
  "「投递与面试」里的状态已经在这之后，不需要更新": "This application is already past that step. There is nothing to update.",
  "「投递与面试」里没有这家公司的面试，不需要取消": "Your tracker has no interview at this company to cancel.",
  "原文里的截止时间已经过去，没有需要更新的内容": "The deadline in the message has passed. There is nothing to update.",
  // Settings
  "把面试邀请、笔试和申请结果写进「投递与面试」。每次写入前都先请你确认。":
    "Bring interview invitations, tests and results into Applications. You are asked before every update.",
  "粘贴通知，或拖入邮件文件": "Paste a message, or drop an email file",
  "不需要设置。在「投递与面试」里点“粘贴通知”，邮件、短信、微信消息都可以；也可以把内容或 .eml 文件放进对话输入框。":
    "No setup. Choose “Paste a message” in Applications. Emails, text messages and chats all work. You can also put the text or an .eml file into the chat box.",
  "高级：让 Coolto 读取邮箱": "Advanced: let Coolto read a mailbox",
  "不想一封封粘贴时再用。Coolto 只读取邮件，不会发送、删除或修改。":
    "For when you do not want to paste each email. Coolto only reads emails. It never sends, deletes or changes them.",
  // Card of an update
  "根据通知更新「投递与面试」": "Update Applications from a message",
  "按你说的更新「投递与面试」": "Update Applications as you said",
  "添加投递并记录进展": "Add an application and its progress",
  "请对照原文核对岗位、状态和时间。接受后只更新这台电脑上的投递记录。":
    "Compare the job, status and time with the message. Accepting only updates the application on this computer.",
  "「投递与面试」里还没有这个岗位。接受后先添加一条投递，岗位描述可以以后再补。":
    "This job is not in Applications yet. Accepting adds the application first. You can add the job description later.",
  "新的投递": "New application",
  "已完成的轮次": "Finished round",
  "原文中的时间": "Time in the message",
  "你说的时间": "Time you said",
  "通知原文": "From the message",
  "你说的话": "What you said",
  "时间相近的面试": "Interviews at about that time",
  "「投递与面试」已更新。": "The tracker is updated.",
  // Cards of a reminder and a note
  "添加一条提醒": "Add a reminder",
  "确认后存进这条投递，到时间由这台电脑发出通知。":
    "Saved with this application once you confirm. This computer notifies you when it is due.",
  "面试轮次": "Interview round",
  "保存投递笔记": "Save a note",
  "确认后存进这条投递，以后在「投递与面试」里可以查看和修改。":
    "Saved with this application once you confirm. You can read and change it in Applications later.",
  "笔记类型": "Kind of note",
  "字数": "Characters",
  "笔记内容": "Note",
  "提醒已保存到「投递与面试」。": "The reminder is saved in Applications.",
  "笔记已保存到「投递与面试」。": "The note is saved in Applications.",
  "填上公司和岗位名就能保存": "Add the company and the role to save.",
};
