/** Errors and results the main process words for the user. */
export const hostMessages: Record<string, string> = {
  "本机身份文件已损坏，无法确认已保存的数据属于哪个工作区。数据没有被改动，请从备份恢复 Coolto 数据文件夹中的 local-desktop/identity.json 后重新启动。":
    "The local identity file is damaged, so Coolto cannot tell which workspace the saved data belongs to. Nothing was changed. Restore local-desktop/identity.json in the Coolto data folder from a backup, then restart.",
  "本机数据库的密钥文件缺失或已损坏，已保存的内容暂时无法读取。数据没有被改动，请从备份恢复 Coolto 数据文件夹中的 payload-key.coolto 后重新启动；没有备份时，可把其中的 sync 文件夹移到别处，Coolto 会以空仓库启动。":
    "The key file of the local database is missing or damaged, so saved content cannot be read for now. Nothing was changed. Restore payload-key.coolto in the Coolto data folder from a backup, then restart. Without a backup, move the sync folder elsewhere and Coolto will start empty.",
  "首次体验进度无法读取，点击“跳过引导”即可直接使用 Coolto。":
    "Onboarding progress cannot be read. Choose “Skip” to start using Coolto.",
  "接口地址换成了另一台服务器，已保存的 API Key 只用于原地址。请重新输入新地址的 API Key。":
    "The address points to a different server, and the saved API key is only for the old one. Enter the API key for the new address.",
  "无法读取本机保存的经历、JD、简历和投递，导出没有完成。数据没有被改动，请重新启动 Coolto 后再试。":
    "Saved experiences, JDs, resumes and applications could not be read, so the export was not completed. Nothing was changed. Restart Coolto and try again.",
  "无法读取已保存的邮箱连接，请在设置中重新连接邮箱":
    "Saved mailbox connections cannot be read. Reconnect the mailbox in Settings.",
  "邮箱授权已过期或被撤销，请在设置中重新连接该邮箱": "Mailbox access expired or was revoked. Reconnect it in Settings.",
  "尚未配置 AI 模型接口，请在「设置 → AI 接口」填写接口地址、模型名和 API Key。":
    "No AI model is set up yet. Enter the address, model name and API key in Settings → AI provider.",
  "有补充内容没有在你本轮消息中逐字出现，已放进确认卡。你确认后才会写入经历并用于简历；拒绝则不会使用。":
    "Some added details do not appear word for word in your latest message, so they are on a confirmation card. They are saved to your experience and used in the resume only if you confirm; if you decline, they are not used.",
  "系统日历中的原事件已不存在，已重新添加面试":
    "The original Calendar event no longer exists. The interview was added again.",
  "完整日历权限刚刚生效，请重启 Coolto 后再次同步":
    "Full Calendar access has just taken effect. Restart Coolto, then sync again.",
  "面试时间尚未确认，请先编辑这场面试并填写时间": "The interview has no time yet. Edit it and enter the time first",
  "面试时长尚未确认，请先编辑这场面试并填写时长": "The interview has no length yet. Edit it and enter the length first",
  "面试时区无效": "The interview time zone is invalid",
  "材料库的密钥文件缺失或已损坏，已保存的材料暂时无法读取。数据没有被改动，请从备份恢复 Coolto 数据文件夹里 materials 中的 repository.key 后重新启动；没有备份时，可把 materials 文件夹移到别处，Coolto 会以空材料库启动。":
    "The key file of the material library is missing or damaged, so saved materials cannot be read for now. Nothing was changed. Restore repository.key in the materials folder of the Coolto data folder from a backup, then restart. Without a backup, move the materials folder elsewhere and Coolto will start with an empty material library.",
  "本机工作区在打开期间被关闭，请重试": "Your local data was closed while it was being opened. Try again.",
  "本机数据还没有打开": "Your local data is not open yet. Try again in a moment.",
  "本机工作区尚未就绪，请稍后重试或重新启动 Coolto":
    "The local workspace is not ready yet. Try again shortly or restart Coolto.",
  "模型服务账户余额不足，请到服务商处充值后再试。":
    "Your model provider account is out of credit. Top it up with the provider and try again.",
  "这项确认不存在或已经失效": "This confirmation no longer exists or has expired.",
  "这项确认正在执行，请稍候": "This confirmation is being carried out. Please wait.",
  "保存问题已经变化，请重新检查": "This save problem has changed. Review it again.",
  "投递状态有两个版本，请先采用另一版本，再重新变更状态":
    "The application status has two versions. Use the other version first, then change the status again.",
  "请先处理投递记录的保存问题": "Resolve the save problem of this application first.",
  "请先处理面试记录的保存问题": "Resolve the save problem of this interview first.",
  "请先处理关联面试的保存问题": "Resolve the save problem of the linked interview first.",
  "请先处理笔记的保存问题": "Resolve the save problem of this note first.",
  "请先处理提醒的保存问题": "Resolve the save problem of this reminder first.",
  "请先处理状态历史的保存问题": "Resolve the save problem of the status history first.",
  "另一版本已删除这条经历，只能接受删除或另存为新经历":
    "The other version deleted this experience. You can only accept the deletion or save yours as a new experience.",
  "请先处理这条经历的保存问题": "Resolve the save problem of this experience first.",
};
