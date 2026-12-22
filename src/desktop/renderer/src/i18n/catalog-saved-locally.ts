/** Wording of a build that keeps everything on this computer: saved, two versions, not saved. */
export const savedLocallyMessages: Record<string, string> = {
  "已保存": "Saved",
  "版本冲突": "Version conflict",
  "写入失败": "Write failed",
  "保存未完成": "Not saved",
  "本地草稿": "Local draft",
  "当前版本": "Current version",
  "Tracker 保存问题": "Tracker save problems",
  "此内容来自个人资料或经历库。为保证两处一致，不能只在简历中单独修改。":
    "This content comes from your profile or experience library. To keep both consistent, it cannot be edited only in this resume.",
  "请输入当前工作区邮箱": "Enter the email of this workspace.",
  "求职数据": "Job search data",
  "修改历史": "Change history",
  "工作区身份与凭证": "Workspace identity and credentials",
  "删除工作区及全部数据": "Delete the workspace and all its data",
  "这项操作不可逆，删除完成后无法恢复。": "This cannot be undone. Deleted data cannot be restored.",
  "Coolto 只能删除保存在这台电脑上的工作区数据；雇主、招聘网站、邮箱/日历 Provider、系统备份和已经提交到外部的数据不会被删除。":
    "Coolto can only delete the workspace data stored on this computer. Data held by employers, job sites, mail or calendar providers, system backups, or already submitted elsewhere is not deleted.",
  "输入当前工作区邮箱": "Enter the workspace email",
  "重新载入工作区": "Reload workspace",
  "确认删除工作区": "Confirm workspace deletion",
  "确认并保存": "Confirm and save",
  "“{company} · {role}”会从这台电脑上删除；关联的 JD 和简历不会被删除。":
    "“{company} · {role}” will be deleted from this computer. The linked JD and resume will not be deleted.",
  "确认后保存到这台电脑，并保留本次确认时的简历内容指纹。":
    "After confirmation, this is saved on this computer with a fingerprint of the resume content you confirmed.",
  "当前状态": "Current status",
  "当前状态与状态历史不一致，请刷新后再操作。":
    "The current status does not match the status history. Refresh before continuing.",
  "投递日期与状态变化来自保存在这台电脑上的投递记录。":
    "Application dates and status changes come from the records saved on this computer.",
  "恢复不会改动简历库中已保存的简历": "Restoring does not change the resume saved in the library",
  "恢复检查点会创建新的工作版本，不删除后续检查点，也不改动简历库中已保存的简历。":
    "Restoring a checkpoint creates a new working version. Later checkpoints and the resume saved in the library stay unchanged.",
  "“{title}”是简历库中已保存的只读版本。确认后，Coolto 会基于它关联的真实 JD 与来源经历重建可编辑的工作副本；不会覆盖已保存的简历。缺少必要来源时会继续向你确认。":
    "“{title}” is a saved, read-only version in the resume library. Coolto will rebuild an editable working copy from its linked JD and source experiences without overwriting the saved resume, and will ask you if a required source is missing.",
  "只读预览": "Read-only preview",
  "正在读取已保存的简历…": "Loading the saved resume…",
  "正在操作 · 已保存版本（只读）": "Working · Saved version (read-only)",
  "导出这台电脑上的经历、JD、简历、投递及面试、笔记、提醒、个人资料和偏好；对话、草稿与任务可选。":
    "Exports the experiences, JDs, resumes, applications with interviews, notes and reminders, profile and preferences on this computer. Conversations, drafts and tasks are optional.",
  "求职数据（推荐）": "Job search data (recommended)",
  "（仅包含这台电脑上的数据）": "(contains only the data on this computer)",
  "保存前会先展示实际变化，确认后才会保存到经历库。":
    "Review the actual changes before they are saved to the experience library.",
  "上一版本": "Previous version",
  "刷新保存状态": "Refresh save state",
  "处理经历保存问题": "Resolve a problem saving this experience",
  "这条经历有两个版本，在同一版本之后发生了不同修改。":
    "This experience has two versions that changed differently after the same version.",
  "最近一次修改未能保存，请选择如何继续。": "The latest change could not be saved. Choose how to continue.",
  "另一版本的内容": "Content of the other version",
  "另一版本已删除这条经历。": "The other version deleted this experience.",
  "接受删除": "Accept deletion",
  "采用另一版本": "Use the other version",
  "这条经历已保存在这台电脑上。": "This experience is saved on this computer.",
  "这条经历有两个内容不同的版本，需要先处理后才能继续编辑。":
    "This experience has two versions with different content. Resolve this before editing.",
  "最近一次修改未能保存，需要先处理后才能继续编辑。": "The latest change could not be saved. Resolve this before editing.",
  "处理保存问题": "Resolve save problem",
  "需要已保存、未归档且质量检查通过的简历": "Requires a saved, unarchived resume that passed the quality check",
  "请先将简历保存到简历库": "Save the resume to the library first",
  "确认后会写入本机偏好（开源版不连接 Coolto 云）。":
    "After confirmation, this is saved to the preferences on this computer (the open-source build does not connect to Coolto cloud).",
  "这条偏好有两个不同的版本；可采用另一版本，或重新应用本机规则。":
    "This preference has two different versions. Use the other version, or reapply your rule.",
  "工作区正处于删除恢复状态，请完成恢复或重新载入工作区。":
    "The workspace is recovering from a deletion. Finish the recovery or reload the workspace.",
  "随 App 提供的政策信息": "Policy information that comes with the app",
  "隐私政策当前不可用": "The privacy policy is not available right now",
  "政策版本": "Policy version",
  "内容哈希": "Content hash",
  "变更类型": "Change type",
  "生效时间": "Effective from",
  "当前无法读取隐私政策，未展示未核验正文。":
    "The privacy policy cannot be read right now, so its unverified text is not shown.",
  "正文与政策记录一致。": "The text matches the policy record.",
  "政策记录与本地正文不一致，当前不会展示未核验正文。":
    "The policy record does not match the local text, so the unverified text is not shown.",
  "确认采用另一版本": "Confirm using the other version",
  "确认后将用另一版本替换当前个人档案。": "After confirmation, the other version replaces your current profile.",
  "确认后保存到这台电脑。": "After confirmation, this is saved on this computer.",
  "个人信息保存在这台电脑上": "Your personal details are stored on this computer",
  "个人信息有两个不同的版本，可重新保存或": "There are two different versions of your details. Save again, or",
  "上次修改未能保存，可重新保存或": "The last change could not be saved. Save again, or",
  "已保存版本较新": "Saved version is newer",
  "删除本地草稿“{title}”？此操作不影响简历库中已保存的简历。":
    "Delete the local draft “{title}”? The resume saved in the library is not affected.",
  "“{title}”的本地草稿与已保存的简历内容不同，请选择本次要查看的版本。":
    "The local draft of “{title}” differs from the saved resume. Choose which version to view.",
  "预览已保存版本": "Preview saved version",
  "预览本地草稿": "Preview local draft",
  "查看隐私政策、导出或清除本机数据；清除前会再次确认。":
    "View the privacy policy, or export or clear the data on this computer. Clearing asks for confirmation first.",
  "“{title}”已保存的版本和本地草稿都有新的修改。请选择处理方式：":
    "Both the saved version of “{title}” and the local draft have new changes. Choose what to do:",
  "使用已保存版本": "Use the saved version",
  "放弃草稿中的修改，以已保存的内容为准": "Discard the changes in the draft and keep the saved content",
  "将本地草稿保存为一份新简历，不影响原版本": "Save the local draft as a new resume without changing the original",
  "覆盖已保存版本": "Overwrite the saved version",
  "用本地草稿替换已保存的内容，此操作不可撤销": "Replace the saved content with the local draft. This cannot be undone",
  "确认用本地草稿覆盖已保存的内容？此操作不可撤销。":
    "Overwrite the saved content with the local draft? This cannot be undone.",
  "确认后保存到这台电脑，可立即查看。":
    "After confirmation, this is saved on this computer and available right away.",
  "处理 Tracker 保存问题": "Resolve Tracker save problems",
  "确认处理保存问题？": "Resolve this save problem?",
  "本地修改将被另一版本替换。": "The other version will replace your change.",
  "本地修改将基于另一版本重新保存。": "Your change will be saved again on top of the other version.",
  "这些修改不会自动覆盖另一版本，请逐项选择处理方式。":
    "These changes never overwrite the other version on their own. Choose what to do with each one.",
  "重新保存本地修改": "Save my change again",
  "处理保存问题失败": "The save problem could not be resolved",
  "采用这条偏好的另一版本": "Use the other version of this preference",
  "在另一版本的基础上重新应用这条偏好": "Reapply this preference on top of the other version",
  "另一版本的内容不在这台电脑上，无法采用": "The other version is not on this computer, so it cannot be used.",
  "另一版本的内容不在这台电脑上，无法重新应用":
    "The other version is not on this computer, so your rule cannot be reapplied.",
  "请先处理这条偏好的保存问题": "Resolve the save problem of this preference first.",
  "保存问题不存在或已经处理": "This save problem no longer exists or is already resolved.",
  "请先处理个人资料的保存问题": "Resolve the save problem of your profile first.",
  "采用个人资料的另一版本": "Use the other version of your profile",
  "接受后将用另一版本替换当前个人资料。": "Accepting replaces your current profile with the other version.",
  "接受后会写入本机个人资料（开源版不连接 Coolto 云）。":
    "Accepting saves this to the profile on this computer (the open-source build does not connect to Coolto cloud).",
  "接受后会写入本机长期偏好（开源版不连接 Coolto 云）。只影响之后的新任务；已生成的简历、投递记录和历史对话不会改变。":
    "Accepting saves this to the long-term preferences on this computer (the open-source build does not connect to Coolto cloud). It affects only new tasks; existing resumes, applications and conversations do not change.",
  "采用长期偏好的另一版本": "Use the other version of this long-term preference",
  "所有示例数据、临时简历和示例浏览器页面都会清理。你的正式数据不会受到影响，之后将直接进入 Coolto 首页。":
    "All sample data, temporary resumes and sample browser pages will be cleaned up. Your own data is not affected, and you will go straight to the Coolto home page.",
  "读取已保存的简历失败": "The saved resume could not be read",
  "{explanation}。": "{explanation}. ",
  "{count} 次 · {from} 至 {to}": "{count} times · {from} to {to}",
  "操作未完成，请稍后重试": "That did not work. Try again in a moment.",
  "Agent 任务操作失败，请重试": "The Agent task action failed. Try again.",
  "经历已保存": "Experience saved",
  "更早的版本没有保存在这台电脑上，当前正文可正常使用。":
    "Earlier versions are not stored on this computer. The current content works as usual.",
  "版本记录读取失败，请重试。当前正文可正常使用。":
    "The version history could not be read. Try again. The current content works as usual.",
  "另一版本已经删除这条经历；接受后当前内容也会从经历仓库移除。":
    "The other version deleted this experience. Accepting also removes the current content from the experience library.",
  "本地内容会保存为一条新的独立经历，原经历按另一版本处理。":
    "Your content is saved as a new, separate experience, and the original follows the other version.",
  "请先处理保存问题": "Resolve the save problem first",
};
