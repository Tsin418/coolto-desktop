/** Why an action of the user was refused or failed, as the main process words it. */
export const hostErrorMessages: Record<string, string> = {
  "待决策操作不存在、已失效或已处理": "This card has expired or was already decided",
  "自定义回答不能为空": "The answer cannot be empty",
  "模型调用失败": "The model request failed",
  // Chats
  "另一个对话正在回复，请等待完成或先停止": "Another chat is replying. Wait for it to finish, or stop it first",
  "正在处理上一条消息，请稍候再试": "Still processing the previous message. Please try again shortly",
  "运行时正在退出，请稍候再试": "The app is closing. Please try again shortly",
  "对话上下文已重置，请重试": "The chat was reset. Please try again",
  "对话不存在或不属于当前用户": "This chat no longer exists",
  "对话暂时无法删除，请稍后重试": "The chat cannot be deleted right now. Try again later",
  "Agent 回复期间不能更换附件": "The attachment cannot be changed during a reply",
  "Agent 回复期间不能移除附件": "The attachment cannot be removed during a reply",
  "系统安全存储不可用，拒绝明文保存本地对话":
    "The secure storage of this system is not available, so the chat was not saved unprotected",
  "系统安全存储不可用，无法读取本地对话":
    "The secure storage of this system is not available, so saved chats cannot be read",
  "无法读取已保存的 AI 接口设置，请重新填写接口地址、模型名和 API Key 后保存":
    "The saved AI settings cannot be read. Enter the API address, the model name and the API key again and save",
  "接口地址不能包含用户名或密码": "The API address cannot contain a user name or password",
  // Profile and experiences
  "个人资料已变化，请重新检查后再确认": "The profile has changed. Check it again before confirming",
  "个人资料已变化，请重新解析附件后确认": "The profile has changed. Read the attachment again before confirming",
  "个人资料确认不存在或已失效": "This profile confirmation has expired",
  "导入资料字段不能为空；请取消勾选而不是清空": "An imported field cannot be empty. Untick it instead of clearing it",
  "经历已达上限 {max} 条，请先归档或删除后再新增。":
    "You have reached the limit of {max} experiences. Archive or delete some before adding more.",
  "这个版本已不在这台电脑上，请重新打开版本记录": "This version is no longer on this computer. Open the version history again",
  "该版本正文已是当前内容": "This version is already the current text",
  "这条经历已不存在": "This experience no longer exists",
  "这条投递已不存在": "This application no longer exists",
  "经历已经归档": "The experience is already archived",
  "经历已经是启用状态": "The experience is already active",
  "检测到多个教育时间区间，请拆成独立教育经历后分别沉淀":
    "Several education periods were found. Split them into separate education entries",
  // Resumes and original resume files
  "已保存的简历已达上限 {max} 份，请先归档后再保存新简历。":
    "You have reached the limit of {max} saved resumes. Archive some before saving a new one.",
  "请先接受或拒绝当前 AI 修改": "Accept or reject the current AI edit first",
  "简历已变化到修订 {revision}，已拒绝用旧版本覆盖，请重新打开简历后再修改":
    "The resume has changed (revision {revision}), so the older version was not saved over it. Open it again before editing",
  "简历已变化到修订 {revision}，请重新调整版面":
    "The resume has changed (revision {revision}). Adjust the layout again",
  "本地简历暂时无法删除，请稍后重试": "The local resume cannot be deleted right now. Try again later",
  "当前简历正在执行其他操作，请稍候再试": "This resume is busy with another action. Please try again shortly",
  "这张卡片保存过的内容已被删除，请重新添加": "What this card saved was deleted since. Add it again",
  "此前保存的简历已删除，请编辑后重新保存": "The saved resume was deleted. Edit the draft and save it again",
  "已保存的简历内容已变化，请重新确认后再覆盖": "The saved resume has changed. Confirm again before replacing it",
  "投递文件名称不能为空": "The file name cannot be empty",
  "投递文件名称不能超过 240 个字符": "The file name can have at most 240 characters",
  "用户原始简历“{name}”的本地文件已缺失": "The file of the original resume “{name}” is missing",
  "用户原始简历“{name}”完整性校验失败": "The file of the original resume “{name}” is damaged or was changed",
  "投递文件不是普通文件：{name}": "This is not a regular file: {name}",
  "投递文件为空：{name}": "The file is empty: {name}",
  "投递文件超过 20MB：{name}": "The file is larger than 20 MB: {name}",
  "投递文件格式与扩展名不一致：{name}": "The content of the file does not match its extension: {name}",
  // Jobs, applications and what belongs to them
  "这个岗位已经归档": "This job is already archived",
  "第 {round} 轮面试已存在": "Interview round {round} already exists",
  "投递追踪里已有同一时间的面试（第 {round} 轮），不需要再次创建":
    "Your tracker already has this interview (round {round}).",
  "投递追踪里已经有「{name}」，请选择那条投递": "Your tracker already has “{name}”. Choose that application.",
  // Agent tasks
  "只有 active 且质量通过的已保存简历可以启动自动找岗":
    "Automatic job search needs a saved resume that is active and meets the standard",
  "可见浏览器未能打开，Agent 任务尚未启动": "The browser could not be opened, so the task has not started",
  "可见浏览器未能打开，Agent 任务保持等待": "The browser could not be opened, so the task keeps waiting",
  "这份简历已归档，不能上传；请先取消归档，或换一份":
    "This resume is archived and cannot be uploaded. Take it out of the archive first, or choose another one",
  "这份简历现在不能生成完整的 PDF，没有上传；请在预览里打开它检查，或重新启动 Coolto 后再试":
    "No complete PDF can be made of this resume right now, so it was not uploaded. Open its preview to check it, or restart Coolto and try again",
  "这份简历生成的 PDF 缺少文字或字体，没有上传":
    "The PDF of this resume lacks text or a font, so it was not uploaded",
  "任务还没有得到你的同意，不能开始": "The task cannot start: you have not agreed to it yet",
  "任务已到期或已停止，请重新开始": "The task has ended or was stopped. Start it again",
  "任务已在运行中": "The task is already running",
  "另一个任务正在运行，请等它停下来再开始": "Another task is running. Wait until it stops",
  "任务已经结束，不能继续运行": "The task has ended and cannot go on",
  "任务的状态刚刚变了，请看一下再试": "The task has just changed. Have a look and try again",
  "任务的设置有变化，请重新开始": "The settings of the task have changed. Start it again",
  "这个任务已不存在": "This task no longer exists",
  "这类任务已停用，不会再运行；以前的结果还能查看和删除。":
    "This kind of task was retired and no longer runs. You can still read or delete its results.",
  "这类任务已停用，不能重新开始；以前的结果还能查看。":
    "This kind of task was retired and cannot be started again. You can still read its results.",
  "这个任务还没有开始过，请在对话里重新说一遍要做什么": "This task never started. Say again in the chat what it should do",
  "这个任务的设置已失效，请重新填写": "The settings of this task have expired. Fill them in again",
  "任务设置不完整，请返回检查后再试": "The settings of the task are incomplete. Go back and check them",
  "任务说明太长了，请控制在 4000 个字以内": "The description is too long. Use at most 4000 characters",
  "任务的结束时间已经过了，请重新选择": "The end of the task is in the past. Choose another one",
  "运行天数要在 1 到 {max} 天之间": "A task can run for 1 to {max} days",
  "检查间隔要在 5 分钟到 24 小时之间": "The interval must be between 5 minutes and 24 hours",
  "只有已保存、未归档且达标的简历才能用来自动找岗":
    "Only a saved resume that is not archived and passes the checks can be used to find jobs",
  "请先选一份简历": "Choose a resume first",
  "这份简历的内容不完整，请重新保存后再试": "This resume is incomplete. Save it again and retry",
  "这份简历已归档、未达标或内容有变化，请重新选一份":
    "This resume was archived, does not pass the checks or has changed. Choose one again",
  "请至少填写一家公司的招聘页": "Enter the careers page of at least one company",
  "请填写 1 到 {max} 家公司的招聘页": "Enter the careers pages of 1 to {max} companies",
  "目前支持 Greenhouse 和 Lever 的公开招聘页": "Public Greenhouse and Lever careers pages are supported",
  "看发出的邮件需要用内置浏览器里的网页邮箱": "Sent mail can only be read from webmail in the built-in browser",
  "请选择要在内置浏览器里打开的邮箱": "Choose the mailbox to open in the built-in browser",
  "有的邮箱已断开，请重新选择": "A mailbox was disconnected. Choose again",
  "用网页邮箱时，需要写明邮箱网站，并允许查看和操作这个网站": "For webmail, name the site of the mailbox and allow reading and using it",
  "「{site}」不像网站地址，请写成 careers.example.com 这样":
    "“{site}” is not a site address. Write it like careers.example.com",
  "现在不能为任务新建对话，请稍后再试": "No chat can be created for the task right now. Try again later",
  "内置浏览器没能打开，任务还没有开始，请再试一次":
    "The built-in browser did not open, so the task has not started. Please try again",
  "这个岗位已不在任务结果里，请刷新后再试": "This job is no longer among the results. Refresh and try again",
  "这份简历已归档或未通过质量检查，不能上传；请换一份或先完善它":
    "This resume is archived or below standard and cannot be uploaded. Choose another one or improve it first",
  "同一岗位和简历已有投递记录，请到投递追踪核对后再处理":
    "This job and resume already have an application. Check it in the tracker first",
  "后台任务的记录读不出来（文件损坏或系统密钥已变化），原文件已保留；其他功能不受影响":
    "The saved background tasks cannot be read: the file is damaged or the system key has changed. The file was kept and everything else works",
  // Updates and clearing data
  "更新包没有 SHA-512 校验值，已停止下载": "The update has no SHA-512 checksum, so the download was stopped",
  "更新包校验失败：SHA-512 不匹配": "The update failed its check: the SHA-512 checksum does not match",
  "下载失败：响应没有内容": "The download failed: the server sent no content",
  "本地数据仍有部分未清除": "Some local data could not be cleared",
  "内置浏览器数据仍有部分未清除": "Some data of the built-in browser could not be cleared",
  "本机凭据仍有部分未清除": "Some credentials on this computer could not be cleared",
};
