/** Export and restore, a start whose data does not open, and closing the window or the app. */
export const dataBackupMessages: Record<string, string> = {
  "开源 Desktop 的数据只在本机。换电脑时，可以在这里导出，再到新电脑上恢复。":
    "The open-source Desktop keeps its data on this computer only. To move to another computer, export it here and restore it there.",
  "导出为一个加密文件，可以在另一台电脑上恢复。总是包含个人资料、偏好、经历及历史版本、岗位、简历、投递及面试、笔记、提醒、投递常用答案、关注的公司、找岗位的设置和面试提醒开关。":
    "Exports to one encrypted file that can be restored on another computer. It always contains your profile, preferences, experiences with earlier versions, jobs, resumes, applications with interviews, notes and reminders, saved application answers, the companies you follow, your job search settings and interview reminder switches.",
  "还要包含": "Also include",
  "对话和匹配报告": "Conversations and match reports",
  "简历草稿与检查点": "Resume drafts and checkpoints",
  "上传的材料和原始简历文件": "Uploaded materials and original resume files",
  "后台任务摘要（只供查看，不会恢复）": "Background task summaries (to read only, not restored)",
  "不包含 AI 接口的 API Key、邮箱授权、浏览器登录状态和日历关联，换电脑后需要重新设置。":
    "Not included: the API key of your AI service, mailbox authorization, browser sign-ins and calendar links. Set these up again on a new computer.",
  "打开文件需要这个密码。Coolto 不保存它，忘记后无法找回。":
    "The file opens only with this passphrase. Coolto does not store it, and it cannot be recovered.",
  "已取消导出": "Export cancelled",
  "有 {count} 项内容无法读取，没有写进文件。": "{count} {count|item|items} could not be read and {count|is|are} not in the file.",
  "从导出文件恢复": "Restore from an export",
  "恢复完成": "Restore finished",
  "把另一台电脑或以前导出的数据加到这里。已有的内容不会被覆盖或删除。":
    "Adds data exported on another computer, or earlier on this one. Nothing already here is overwritten or deleted.",
  "数据已保存到这台电脑。点击“完成”后 Coolto 会重新载入。": "The data is saved on this computer. Coolto reloads when you click Done.",
  "选择导出文件": "Choose export file",
  "换一个文件": "Choose another file",
  "查看内容": "Show contents",
  "导出于 {time}": "Exported {time}",
  "已保存的简历": "Saved resumes",
  "这台电脑上打不开的数据会先移到数据文件夹里的“unreadable-data”，不会删除。":
    "The data on this computer that does not open is first moved to “unreadable-data” in the data folder. It is not deleted.",
  "没有可以新增的内容。": "There is nothing new to add.",
  "这个文件里没有可以恢复的数据。": "This file contains no data to restore.",
  "AI 接口的 API Key、邮箱授权、浏览器登录状态和日历关联不在导出文件里，需要重新设置。后台任务摘要只供查看，不会恢复。":
    "The API key of your AI service, mailbox authorization, browser sign-ins and calendar links are not in an export; set them up again. Background task summaries are to read only and are not restored.",
  "完成": "Done",
  "正在恢复…": "Restoring…",
  "无法读取这个文件，请重试": "This file could not be read. Try again.",
  "请先选择导出文件": "Choose an export file first.",
  "请输入导出密码": "Enter the export passphrase.",
  "无法打开导出文件，请重试": "The export file could not be opened. Try again.",
  "恢复没有完成，请重试": "The restore did not finish. Try again.",
  "经历": "Experiences",
  "保存的岗位": "Saved jobs",
  "简历草稿": "Resume drafts",
  "投递": "Applications",
  "对话": "Conversations",
  "材料": "Materials",
  "原始简历文件": "Original resume files",
  "投递常用答案": "Saved application answers",
  "；": "; ",
  "新增 {count}": "{count} to add",
  "已恢复 {count}": "{count} restored",
  "已有 {count}，保持不变": "{count} already here, unchanged",
  "{count} 份放不下，最多保存 {max} 份": "{count} did not fit: at most {max} are kept",
  "{count} 家放不下，最多关注 {max} 家": "{count} did not fit: at most {max} can be followed",
  "{count} 项无法读取，已跳过": "{count} unreadable, skipped",
  "{count} 项无法恢复：这台电脑上的列表读不出来": "{count} cannot be restored: the list on this computer is unreadable",
  "这不是 Coolto 的数据导出文件，请重新选择。": "This is not a Coolto data export. Choose another file.",
  "这个文件由更新版本的 Coolto 导出，请先更新 Coolto 再恢复。":
    "This file was exported by a newer version of Coolto. Update Coolto first, then restore it.",
  "文件超过 256 MiB，无法恢复。": "The file is larger than 256 MiB and cannot be restored.",
  "导出文件已损坏或不完整，请换一份导出文件。": "The export file is damaged or incomplete. Use another export.",
  "导出密码不正确，请重新输入。": "The export passphrase is not correct. Enter it again.",
  "无法读取这个文件，请确认它还在原来的位置，并且没有被其他程序占用。":
    "This file could not be read. Check that it is still in place and not in use by another program.",
  "请重新选择导出文件": "Choose the export file again.",
  "请先输入导出密码": "Enter the export passphrase first.",
  "正在恢复，请稍候": "A restore is running. Please wait.",
  "Agent 正在运行，请等它完成或停止后再恢复。": "The Agent is running. Wait for it to finish or stop it, then restore.",
  "恢复没有全部完成。已恢复的内容会保留，原有数据没有改动，可以用同一个文件再试一次。":
    "The restore did not finish. What was restored stays, your existing data is unchanged, and you can try again with the same file.",
  "恢复没有全部完成。磁盘空间不足。已恢复的内容会保留，原有数据没有改动，可以用同一个文件再试一次。":
    "The restore did not finish: the disk is full. What was restored stays, your existing data is unchanged, and you can try again with the same file.",
  "本机数据现在打不开，没有恢复任何内容。请重新启动 Coolto 后再试。":
    "The data on this computer does not open right now, and nothing was restored. Restart Coolto and try again.",
  "本机数据暂时打不开，请稍后再试。": "The data on this computer does not open right now. Try again later.",
  "打不开的数据没能移开，可能有其他程序正在使用这些文件。没有数据被删除，请关闭那些程序后再试。":
    "The data that does not open could not be moved; another program may be using the files. Nothing was deleted. Close that program and try again.",
  "移开打不开的数据后，仍无法建立新的工作区。没有数据被删除，请重新启动 Coolto 后再试。":
    "A new workspace could not be created even after moving the data that does not open. Nothing was deleted. Restart Coolto and try again.",
  "系统的安全存储现在不可用，请先解锁或恢复它，再重新打开 Coolto。":
    "The secure storage of your system is not available. Unlock or repair it, then reopen Coolto.",
  "本机数据正被其他程序使用，请关闭那个程序后再试。": "Another program is using the data on this computer. Close it and try again.",
  "磁盘空间不足，请腾出一些空间后再试。": "The disk is full. Free some space and try again.",
  "磁盘空间不足，这次修改没有保存。请腾出一些空间后再试。": "The disk is full, so this change was not saved. Free some space and try again.",
  "本机数据正被其他程序使用，这次修改没有保存。请关闭那个程序后再试。":
    "Another program is using the data on this computer, so this change was not saved. Close it and try again.",
  "Coolto 没有权限读写数据文件夹，请检查该文件夹的权限后再试。":
    "Coolto may not read or write its data folder. Check the permissions of the folder and try again.",
  "这台电脑解不开已保存的数据": "This computer cannot unlock the saved data",
  "数据用另一个系统账户或另一台电脑的密钥加密，或者密钥文件丢失了。如果你移动过数据文件夹，请放回原来的电脑和账户里打开。":
    "The data was encrypted with the key of another system account or computer, or its key file is lost. If you moved the data folder, put it back where it came from and open it there.",
  "本机数据库已损坏": "The local database is damaged",
  "Coolto 读不出保存的经历、岗位、简历和投递。文件还在，没有被改动。":
    "Coolto cannot read the saved experiences, JDs, resumes and applications. The files are still there and were not changed.",
  "无法确认已保存的数据属于谁": "Coolto cannot tell whose data this is",
  "数据文件夹里的身份文件已损坏。数据没有被改动；如果你有备份，把 local-desktop 文件夹里的 identity.json 放回去就能打开。":
    "The identity file in the data folder is damaged. The data was not changed. If you have a backup, putting identity.json back into the local-desktop folder opens it again.",
  "系统的安全存储现在不可用": "The secure storage of your system is not available",
  "Coolto 用它保管加密数据的密钥。数据没有问题，请解锁系统钥匙串或重新登录电脑，然后再试一次。":
    "Coolto keeps the key for your data there. The data itself is fine. Unlock the system keychain or sign in to the computer again, then try again.",
  "本机数据正被其他程序使用": "Another program is using the local data",
  "请关闭可能占用它的程序，例如备份、同步或杀毒软件，然后再试一次。":
    "Close programs that may be holding it, such as backup, sync or antivirus software, then try again.",
  "磁盘空间不足": "The disk is full",
  "Coolto 无法打开本机数据。请腾出一些空间，然后再试一次。": "Coolto cannot open the local data. Free some space, then try again.",
  "没有权限读写数据文件夹": "No permission for the data folder",
  "请检查数据文件夹的权限，或关闭正在使用它的程序，然后再试一次。":
    "Check the permissions of the data folder, or close the program that is using it, then try again.",
  "本机数据没有打开": "The local data did not open",
  "原因没能确定，数据没有被改动。请先再试一次，或重新启动 Coolto。":
    "The cause is not known, and the data was not changed. Try again first, or restart Coolto.",
  "打开本机数据用的时间比平时长": "Opening the local data takes longer than usual",
  "可以继续等待，打开后会自动进入。如果一直没有反应，请退出 Coolto 后重新打开。":
    "You can keep waiting; Coolto continues as soon as it opens. If nothing happens, quit Coolto and open it again.",
  "正在打开…": "Opening…",
  "再试一次": "Try again",
  "打开数据文件夹": "Open data folder",
  "无法打开数据文件夹": "The data folder could not be opened.",
  "没有导出文件时，可以先重新开始。打不开的数据会移到数据文件夹里的 unreadable-data，不会删除；还能打开的对话和简历草稿会留在应用里。":
    "Without an export you can start over. The data that does not open is moved to unreadable-data in the data folder and is not deleted. Chats and resume drafts that still open stay in the app.",
  "保留旧数据，重新开始": "Keep the old data and start over",
  "正在移开…": "Moving…",
  "打不开的数据没能移开，没有数据被删除，请重试": "The data that does not open could not be moved. Nothing was deleted. Try again.",
  "不再需要这些数据时，也可以直接清除。": "If you no longer need this data, you can also clear it.",
  "还有填写的内容没有保存": "Something you typed is not saved",
  "“{forms}”还开着，Coolto 因此没有退出。返回可以先保存；直接退出，刚才填写的内容会丢失。":
    "“{forms}” is still open, so Coolto has not quit. Go back to save it first. If you quit now, what you typed is lost.",
  "返回保存": "Go back and save",
  "关闭窗口后留在系统托盘": "Stay in the system tray after closing the window",
  "提醒和正在运行的任务会继续。关闭这一项后，点窗口的关闭按钮会退出 Coolto。":
    "Reminders and running tasks continue. When this is off, the close button of the window quits Coolto.",
  "设置没有保存，请重试": "The setting was not saved. Try again.",
  "有已保存的记录损坏，这一页无法读取。如果有以前的导出文件，请在“设置 → 隐私与数据”用“从导出文件恢复”找回。":
    "A saved record is damaged, so this page cannot be read. If you have an earlier export file, use “Restore from an export” under Settings → Privacy & data.",
  "磁盘空间不足，导出没有完成。请清理空间或换一个位置。": "The disk is full, so the export was not completed. Free up space or choose another place.",
  "这个位置不能写入，请换一个文件夹。": "This place cannot be written to. Choose another folder.",
  "内容超过导出上限 256 MiB。请取消勾选“上传的材料和原始简历文件”后重试，文件需要另行保存。":
    "The content is over the export limit of 256 MiB. Clear “Uploaded materials and original resume files” and try again; keep those files separately.",
  "内容超过导出上限 256 MiB，请减少勾选的内容后重试。": "The content is over the export limit of 256 MiB. Tick fewer boxes and try again.",
  "从另一台电脑恢复": "Restore from another computer",
  "有保存的内容读不出来，列表里没有显示它们": "Some saved items cannot be read and are missing from the lists",
  "文件没有被删除。有以前的导出文件时，可以用它找回；没有时，请先导出其余内容作为备份。": "Nothing was deleted. An earlier export file can bring them back. If you have none, export the rest as a backup first.",
  "打开隐私与数据": "Open Privacy & data",
  "Coolto 在清除本机数据时关闭了，没有清除完": "Coolto closed while clearing local data, before everything was cleared",
  "有些内容可能还在这台电脑上，请再清除一次。": "Some content may still be on this computer. Clear it again.",
  "Coolto 在恢复数据时关闭了，没有恢复完": "Coolto closed during a restore, before everything was back",
  "有些内容可能还没有回来，请用同一个导出文件再恢复一次。已经恢复的内容不会重复。": "Some content may be missing. Restore the same export file again; what is already here is not duplicated.",
  "个人信息 {count} 项": "Personal information: {count}",
  "经历 {count} 项": "Experiences: {count}",
  "目标岗位 {count} 项": "Target jobs: {count}",
  "已保存的简历 {count} 项": "Saved resumes: {count}",
  "投递记录 {count} 项": "Applications: {count}",
  "面试、笔记、提醒或状态记录 {count} 项": "Interviews, notes, reminders or status records: {count}",
  "偏好 {count} 项": "Preferences: {count}",
  "简历草稿 {count} 项": "Resume drafts: {count}",
  "对话 {count} 项": "Conversations: {count}",
  "原始简历文件 {count} 项": "Original resume files: {count}",
};
