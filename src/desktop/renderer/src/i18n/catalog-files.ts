/**
 * What the host says about a chosen file, a pasted link or a material, on a page or in a chat.
 * A name stays inside “…” in the English text too, so that it is recognized as a name there.
 */
export const fileMessages: Record<string, string> = {
  // Reading a file.
  "“{name}”设有打开密码，无法读取。请另存一份不带密码的文件，再重新选择":
    "“{name}” is protected by a password. Save a copy without a password and choose that one",
  "“{name}”不是有效的 PDF，或文件已损坏": "“{name}” is not a valid PDF, or it is damaged",
  "“{name}”不是有效的 DOCX，或文件已损坏": "“{name}” is not a valid DOCX, or it is damaged",
  "“{name}”设有密码，或是旧版 Word 文件。请在 Word 中另存为不带密码的 .docx，再重新选择":
    "“{name}” has a password or is an old Word file. Save it in Word as a .docx without a password and choose that one",
  "“{name}”展开后的内容太多，请拆分成几份再添加":
    "“{name}” holds too much once it is unpacked. Split it into several files and add those",
  "无法识别文本文件编码": "The encoding of this text file is not recognized",
  "已删除经历不能修改": "This experience was deleted and cannot be changed",
  "“{name}”里没有可读取的文字，可能是照片或扫描件。请换一份能选中文字的文件，或把文字直接粘贴到对话":
    "“{name}” has no text that can be read; it may be a photo or a scan. Use a file with text that can be selected, or paste the text here",
  "“{name}”第 {pages} 页没有可读取的文字，可能是照片或扫描件。请换一份能选中文字的文件，或把文字直接粘贴到对话":
    "“{name}” has no text that can be read on page {pages}; it may hold a photo or a scan. Use a file with text that can be selected, or paste the text here",
  "“{name}”是图片或扫描件，本机识别没有成功：{reason}。请换一份更清楚或能选中文字的文件，或把文字直接粘贴到对话":
    "“{name}” is a picture or a scan, and its text could not be recognized: {reason}. Use a sharper file or one with text that can be selected, or paste the text here",
  "“{name}”是图片或扫描件，本机没有识别出文字。请换一份更清楚或能选中文字的文件，或把文字直接粘贴到对话":
    "“{name}” is a picture or a scan, and no text was found in it. Use a sharper file or one with text that can be selected, or paste the text here",
  "未能从 {name} 提取文本": "No text was found in “{name}”",
  "材料文本超过 {count} 字符，请拆分后上传": "The text is longer than {count} characters. Split the file and add the parts",
  "PDF 页数超过 50 页上限": "The PDF has more than 50 pages",
  "图片材料不能进入对话附件通道": "Images cannot be attached to a chat",
  "未找到用户明确选择的附件：{name}": "The chosen file is no longer available: “{name}”",
  "为了保护本地文件边界，不能选择符号链接或已失效的附件":
    "Shortcuts (symbolic links) and files that no longer exist cannot be chosen",
  "不支持的附件类型：{name}；仅支持 PDF、DOCX、TXT、MD、PNG、JPG":
    "This file type is not supported: “{name}”. Use PDF, DOCX, TXT, MD, PNG or JPG",
  "对话只能识别 PNG 和 JPG 图片，请截图后粘贴，或另存为 PNG 再添加":
    "The chat can only read PNG and JPG pictures. Paste a screenshot instead, or save the picture as PNG",
  "图片超过 20 MB，请缩小或截取需要的部分": "The picture is larger than 20 MB. Make it smaller, or cut out the part you need",
  "图片像素太多，请缩小或截取需要的部分": "The picture has too many pixels. Make it smaller, or cut out the part you need",
  "图片里没有识别出文字，请换一张更清楚的截图": "No text was found in the picture. Try a sharper screenshot",
  "正在识别图片里的文字…": "Reading the text in the picture…",
  "已识别图片里的文字。可能有错字，请先核对再发送。": "The text of the picture is in the box. Check it for mistakes before you send it.",
  "一次只能识别一张图片，这次识别了“{name}”。其余的请再添加一次。":
    "One picture is read at a time, and this time it was “{name}”. Add the others again.",
  "取消识别": "Stop reading",
  "这份文件不在电脑上，请先保存再添加": "This file is not on this computer. Save it first, then add it",
  "不支持的附件类型：{name}；仅支持 PDF、DOCX、TXT、MD":
    "This file type is not supported: “{name}”. Use PDF, DOCX, TXT or MD",
  "附件不是普通文件：{name}": "This is not a file: “{name}”",
  "附件超过 {size}MB：{name}": "The file is larger than {size} MB: “{name}”",
  "附件“{name}”已失效或被替换，请重新选择": "“{name}” was changed or removed. Choose it again",
  "导入失败，请重试": "The import failed. Try again",
  // The card of an imported resume.
  "“{title}”里有原文件中没有的数字或日期，请核对：{values}":
    "“{title}” has numbers or dates that are not in the file, please check: {values}",
  // Original resumes.
  "最多保存 {max} 份原始简历，请先删除一份后重试":
    "You can keep up to {max} original resumes. Delete one, then try again.",
  "备注不能超过 {max} 个字符": "A note can have at most {max} characters",
  // Reading a link.
  "链接重定向无效": "The link redirects to an invalid address",
  "链接重定向过多": "The link redirects too often",
  "网页没有足够的可读正文，可能需要登录或在浏览器中加载。请在内置浏览器打开，或直接粘贴正文":
    "The page has too little readable text. It may need a sign-in or a browser. Open it in the built-in browser or paste the text",
  "不能抓取内网或本机地址": "Addresses on this computer or in a private network cannot be read",
  "找不到这个网站，请检查链接和网络": "This website was not found. Check the link and your network",
  "这个页面不存在（状态码 {status}），岗位可能已下线。请核对链接，或直接粘贴正文":
    "This page does not exist (status {status}). The job may be closed. Check the link, or paste the text",
  "网站拒绝了读取（状态码 {status}），可能需要登录或人机验证。请在内置浏览器打开，或直接粘贴正文":
    "The website refused (status {status}). It may need a sign-in or a check that you are human. Open it in the built-in browser, or paste the text",
  "网站没有返回这个页面（状态码 {status}），请稍后再试，或直接粘贴正文":
    "The website did not return this page (status {status}). Try again later, or paste the text",
  "这个链接不是网页，可能是文件。请直接粘贴正文，或把文件添加到对话":
    "This link is not a web page; it may be a file. Paste the text, or add the file in chat",
  "网页过大，这里读不了。请在内置浏览器打开，或直接粘贴正文":
    "The page is too large to read here. Open it in the built-in browser, or paste the text",
  "网站要求先通过人机验证，这里读不到岗位。请在内置浏览器打开并完成验证，或直接粘贴正文":
    "The website first wants to check that you are human, so the job cannot be read here. Open it in the built-in browser and complete the check, or paste the text",
  "这个页面要登录后才能看。请在内置浏览器登录后打开，或直接粘贴正文":
    "This page needs a sign-in. Sign in and open it in the built-in browser, or paste the text",
  "这个页面的内容要在浏览器里才会显示，这里读不到。请在内置浏览器打开，或直接粘贴正文":
    "This page shows its content only in a browser, so it cannot be read here. Open it in the built-in browser, or paste the text",
  "页面显示这个岗位已关闭或下线，没有岗位描述了。如果你有描述，可以直接粘贴正文":
    "The page says this job is closed, and the description is gone. If you have it, paste the text",
  "没有在这个页面上认出岗位。请核对链接，或直接粘贴正文": "No job was found on this page. Check the link, or paste the text",
  "页面显示这个岗位已关闭或下线，请先确认是否还能投递": "The page says this job is closed. Check whether you can still apply",
  "链接打开的是职位列表，原来的岗位可能已下线。请选择一个岗位，或直接粘贴正文":
    "The link opens a list of jobs. The job itself may be closed. Choose a job, or paste the text",
  "这个页面写了多个岗位，请分别保存": "This page describes several jobs. Save each on its own",
  "这个页面有多个岗位。请选择要保存的，或直接粘贴正文": "This page has several jobs. Choose the ones to save, or paste the text",
  "网页太久没有响应，请稍后再试，或直接粘贴正文": "The page took too long to answer. Try again later, or paste the text",
  "无法连接到这个网站，请检查网络和链接，或直接粘贴正文": "This website cannot be reached. Check your network and the link, or paste the text",
  "只接受完整的 HTTPS 链接": "Enter a complete HTTPS link",
  "这里读取的链接只允许 HTTPS。请在内置浏览器打开，或直接粘贴正文":
    "Only HTTPS links can be read here. Open it in the built-in browser, or paste the text",
  "链接不能包含用户名或密码": "The link must not contain a user name or password",
  // The material library.
  "Material {id} 不存在": "This material no longer exists: “{id}”",
  "材料删除确认已取消或已使用": "The deletion was canceled or already done",
  "材料数量超过单个导出包上限 {count} 份，无法生成可恢复的导出包":
    "The library has more than {count} materials, too many for one backup file",
  "材料仓库账号范围不一致": "The library holds materials of another workspace",
  "材料内容无效": "The content of a material is not valid",
  "文件内容无效": "The content of a file is not valid",
  "这份材料的文件已损坏，读不出来。重新导入原来的文件就能恢复它。":
    "The file of this material is damaged and cannot be read. Import the original file again to restore it.",
  "材料 {id} 原始字节指纹不匹配": "The stored file of a material is damaged: “{id}”",
  "材料备份文件无效": "This is not a valid material backup",
  "材料 {id} 已存在但内容不一致": "A material in the backup exists here with other content: “{id}”",
  "材料文件引用必须来自当前用户明确选择的文件": "Choose the file again",
  "材料服务正在关闭，不能开始新操作": "The app is closing",
  "材料账号不能为空": "The workspace is not ready. Restart the app",
  "不支持的材料类型：{type}": "This file type is not supported: “{type}”",
  "材料已删除，关系提案失效": "The material was deleted; nothing was linked",
  "材料已变化，请重新查看删除影响": "This material changed. Check again what deleting it affects",
  "材料版本已变化，关系提案失效，请重新确认": "The material changed. Choose the experiences again",
  "材料关系提案已存在": "This link is already being saved",
  "材料关系提案执行状态无效": "The link could not be saved. Choose the experiences again",
  "材料关系提案不存在或已经处理": "This link was already saved or canceled",
  "材料关系提案正在恢复": "This link is being checked. Try again in a moment",
  "材料关系已存在，请重新读取当前材料": "This link already exists",
  "宿主准备回执无效": "The link could not be saved. Try again",
  "系统安全存储不可用，无法打开材料仓库":
    "Secure storage of the system is not available, so the material library cannot be opened",
  "材料导入后无法读取本地视图": "The material was imported but cannot be shown. Refresh the list",
  // Recognizing text.
  "OCR 处理失败，请重试": "Text recognition failed. Try again",
  "OCR 结果已过期，请重新读取当前材料": "The recognized text is out of date. Refresh the list",
  "OCR 确认绑定已失效，请重新处理材料": "The recognized text no longer fits the file. Recognize it again",
  "OCR worker 返回结果无效": "Text recognition returned no usable result",
  "OCR 片段结果无效": "Text recognition returned no usable result",
  "OCR 服务已关闭": "Text recognition has stopped",
  "OCR 输入超过 20 MiB": "The file is too large for text recognition (20 MB)",
  "材料没有待确认的 OCR 结果": "There is no recognized text to confirm",
  "当前 OCR 不需要重复确认": "This text is already confirmed",
  "OCR 已过期，请重新处理": "The recognized text has expired. Recognize it again",
  "修正后的 OCR 文本超过 180000 字符上限": "The corrected text is longer than 180,000 characters",
  "OCR 结果绑定不完整，请重新处理": "The recognized text is incomplete. Recognize it again",
  "原件加密保存在 Coolto 里，其他程序不能直接打开。要查看或发送，请另存一份。":
    "The original is stored encrypted in Coolto, so other programs cannot open it. Save a copy to view or send it.",
  "打开": "Open",
  "另存一份…": "Save a copy as…",
  "已另存为“{name}”": "Saved a copy as “{name}”",
  "这台电脑上没有能打开它的程序，请在文件夹中查看": "No program on this computer can open it. Look at it in its folder instead.",
  "另存的那份已经不在原来的位置，请再存一次": "The saved copy is no longer where it was. Save it again.",
  "那里已经有同名文件，请换一个名字": "A file with this name already exists there. Choose another name.",
  "磁盘空间不足，没有存成": "The disk is full, so nothing was saved.",
  "同名文件正被其他程序打开，请先关闭它或换一个名字": "Another program has this file open. Close it there or choose another name.",
  "没有存成，请换一个文件夹再试": "Nothing was saved. Try another folder.",
  "材料不存在或已删除": "The material does not exist or was deleted",
  "已取消识别": "Text recognition was canceled",
  "识别没有完成，请重试": "The text was not read. Try again",
  "没有要停止识别的材料": "There is no material whose reading could be stopped",
  "材料已删除，OCR 结果已丢弃": "The material was deleted; the recognized text was dropped",
  "OCR 尚未获得用户确认，不能建立经历关系": "Check and confirm the recognized text first",
  "OCR 已过期，请重新处理后再建立经历关系": "The recognized text has expired. Recognize it again before linking",
  "OCR 证据不足，不能建立经历关系": "The recognized text is too uncertain to link this material",
  "OCR 页数超过 50 页上限": "The scan has more than 50 pages",
  "OCR 像素超过上限": "The pages are too large for text recognition",
  "OCR 语言资源无效: {name}": "A language file for text recognition is missing: “{name}”. Reinstall the app",
  "OCR 文档已超过 600 秒时限": "Text recognition took longer than 10 minutes and was stopped",
  "OCR 超过 600 秒文档时限": "Text recognition took longer than 10 minutes and was stopped",
  "OCR 单页超过 120 秒时限": "One page took longer than 2 minutes and recognition was stopped",
  "OCR 文本超过 180000 字符上限": "The recognized text is longer than 180,000 characters",
  "OCR 片段超过上限": "The file has too much text for recognition",
  "OCR 图片尺寸无法安全解析": "The size of this image cannot be read",
  "OCR JPEG 尺寸无法安全解析": "The size of this image cannot be read",
  "识别这份文件需要的内存过多，已停止": "Text recognition needed too much memory and was stopped",
  "OCR worker 已关闭": "Text recognition has stopped",
  "OCR job 已经在处理中": "The text is already being recognized",
  "写入 {count} 条经历": "Experiences to add: {count}",
  "导入个人资料与 {count} 条经历": "Profile details, and experiences to add: {count}",
  "这些经历已在我的经历里": "These experiences are already in your library",
  "没有新的经历要保存。要更新已有的经历，请在我的经历里修改，或直接告诉我。":
    "There is nothing new to save. To update an experience, edit it in your experiences or tell me here.",
  "已跳过：我的经历里已有“{title}”，类别、组织、角色和时间都相同":
    "Skipped: “{title}” is already in your library with the same type, organization, role and dates",
};
