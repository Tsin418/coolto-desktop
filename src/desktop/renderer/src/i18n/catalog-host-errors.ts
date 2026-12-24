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
  "同一岗位和简历已有投递记录，请到投递追踪核对后再处理":
    "This job and resume already have an application. Check it in the tracker first",
  "Agent 任务本地状态无法读取（文件损坏或系统密钥已变化），已保留原文件；其它功能不受影响":
    "The saved state of Agent tasks cannot be read: the file is damaged or the system key has changed. The file was kept and everything else works",
  // Updates and clearing data
  "更新包没有 SHA-512 校验值，已停止下载": "The update has no SHA-512 checksum, so the download was stopped",
  "更新包校验失败：SHA-512 不匹配": "The update failed its check: the SHA-512 checksum does not match",
  "下载失败：响应没有内容": "The download failed: the server sent no content",
  "本地数据仍有部分未清除": "Some local data could not be cleared",
  "内置浏览器数据仍有部分未清除": "Some data of the built-in browser could not be cleared",
  "本机凭据仍有部分未清除": "Some credentials on this computer could not be cleared",
};
