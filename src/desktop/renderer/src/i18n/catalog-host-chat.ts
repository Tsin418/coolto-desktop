/**
 * Whole sentences the app itself puts into a chat: requests behind a button, and what the
 * host says without the model. They are stored in Chinese and translated where they are shown
 * or sent, so an old chat follows the language too.
 */
export const hostChatMessages: Record<string, string> = {
  // Requests behind a button.
  "请把这份材料尽可能完整地沉淀到经历仓库，保留全部数字、关键产出和逻辑链。":
    "Save this material to my experience library as completely as possible. Keep all numbers, key outputs and the reasoning.",
  "这是与我某段经历相关的网页链接，请把内容尽可能完整地沉淀到经历仓库，保留全部数字、关键产出和逻辑链：":
    "This webpage is about one of my experiences. Save its content to my experience library as completely as possible, with all numbers, key outputs and the reasoning: ",
  "我想先告诉你一段经历，请引导我补充职责、方法、成果和可核验事实，并帮我写进经历仓库。":
    "I want to tell you about an experience. Guide me through responsibilities, methods, results and verifiable facts, then save it to my experience library.",
  "请基于我的全部经历生成一份不关联任何 JD 的高质量一页通用简历。":
    "Create a high-quality one-page general resume from all my experience, not tied to any job description.",
  "我想继续补充一段经历中的职责、方法、交付物或成果，请引导我并帮我保存到经历仓库。":
    "I want to add responsibilities, methods, deliverables or results to an experience. Guide me and save it to my experience library.",
  "请继续完成刚才未完成的任务；从已保留的有效进度继续，如果缺少信息只问一个具体问题。":
    "Continue the unfinished task from the progress that was kept. If something is missing, ask one specific question.",
  "请继续完成刚才未完成的任务。上一张卡片我已经接受，但 Coolto 随后就关闭了：请先查一下那一步的内容是否已经保存，已经保存的不要再准备一次。如果缺少信息只问一个具体问题。":
    "Continue the unfinished task. I accepted the last card, but Coolto closed right after: check first whether that step was saved, and do not prepare it again if it was. If something is missing, ask one specific question.",
  "这个任务在单独的对话里运行，过程和结果可以在左侧的对话历史中打开。":
    "This task runs in a chat of its own. Open it from the chat history on the left to see the progress and the result.",
  "请重新开始刚才的任务，重新检查当前资料后执行；不要复用失败的中间状态。":
    "Start the last task again. Check the current data first and do not reuse the failed state.",
  "简历用中文写。": "Write the resume in Chinese.",
  "简历用英文写。": "Write the resume in English.",
  "请为岗位「{title}」生成针对性简历。": "Create a tailored resume for the job “{title}”.",
  "请为岗位「{title}」匹配经历库，并给出匹配结果。":
    "Match the job “{title}” with my experience library and show the result.",
  "请为「{company}」的岗位「{title}」生成针对性简历。":
    "Resume for “{company}”, “{title}”: create a tailored resume.",
  "请为「{company}」的岗位「{title}」匹配经历库，并给出匹配结果。":
    "Match “{company}”, “{title}” with my experience library and show the result.",
  "请基于当前匹配报告，为岗位「{title}」生成针对性一页简历。":
    "Use the current match report to create a tailored one-page resume for the job “{title}”.",
  "请根据我的经历和岗位「{title}」，帮我准备面试问题与作答要点。":
    "Prepare interview questions and answer points based on my experience and the job “{title}”.",
  "请根据我的经历和「{company}」的岗位「{title}」，帮我准备面试问题与作答要点。":
    "Prepare interview questions and answer points based on my experience and the job “{title}” at “{company}”.",
  "请分析当前浏览器中的岗位页面「{title}」并准备入库。页面地址：":
    "Analyze the job page “{title}” in the browser and prepare to save it. Page address: ",
  "。优先读取当前浏览器页面；若页面不可用，再抓取该公开链接。":
    ". Read the page in the browser first; if it is not available, read the public link.",
  // What became of a card the user accepted.
  "已保存到经历仓库：{count} 条经历。": "Experiences saved to the library: {count}.",
  "偏好已保存。": "Preference saved.",
  "偏好已更新。": "Preference updated.",
  "未勾选需要更新的字段，个人资料未变更": "No field was selected, so the profile was not changed.",
  "个人资料已更新": "Profile updated.",
  "个人资料已按所选字段更新": "The selected profile fields were updated.",
  "已保存到常用回答。": "Added to your saved answers.",
  "已删除这条常用回答。": "This saved answer was deleted.",
  "这条常用回答之前已经删除。": "This saved answer had already been deleted.",
  "提醒已添加到 App 日程。": "The reminder was added to the app schedule.",
  "请在浏览器里核对内容并自己点提交，然后到「Agent 任务」页选择「已投递」或「标记为未投递」。":
    "Check the form in the browser and submit it yourself, then choose “Applied” or “Mark as not submitted” on the Agent tasks page.",
  "本次岗位投递已确认，Agent 将在页面未变化时继续提交。":
    "Application confirmed. The agent submits it if the page has not changed.",
  "已授予当前浏览器页面写权限（5 分钟无操作自动收回）":
    "The agent may now operate this page. Access ends after 5 minutes without activity.",
  "已把《{file}》放进「{field}」": "“{file}” was added to “{field}”.",
  "已根据邮件保存面试安排。": "The interview was saved from the email.",
  "已确认 {count} 条 AI 补写内容": "AI additions confirmed: {count}",
  "已取消 PDF 导出，没有创建文件。": "PDF export canceled. No file was created.",
  "PDF 已导出：{file}": "PDF exported: {file}",
  "简历已保存：{title}": "Resume saved: {title}",
  // What the host says.
  "OK，已经确认要生成简历了，我现在开始生成。": "OK, you want a resume. I am starting now.",
  "已切换到通用简历《{title}》，现在可以用它继续准备这个岗位的投递。":
    "Switched to the general resume “{title}”. You can use it to apply for this job.",
  "已切换到通用简历《{title}》。这份简历未达标，我不会继续自动扩写；需要的话，可以在预览上方查看原因，再决定是否保存或导出。":
    "Switched to the general resume “{title}”. It is below the standard and I will not extend it automatically. You can see why above the preview, then decide whether to save or export it.",
  "你还没有通用简历。可以新建对话，发送“生成一份通用简历”；写好后就能用它投递这个岗位。当前草稿仍保留在本机。":
    "You have no general resume yet. Start a new chat and send “Create a general resume”. Then you can apply for this job with it. The current draft stays on this computer.",
  "好的，我不会继续生成或投递这个岗位。本次会话结束；当前草稿未达标，会保留在本机，不会用于投递。":
    "OK, I will not go on with this job. The draft is below the standard. It stays on this computer and is not used for applications.",
  "AI 试了多次，仍没有写出一份事实可靠、达到标准的针对性简历。你可以直接使用通用简历继续投递，或者不继续投递这个岗位。":
    "After several attempts there is still no tailored resume that is true to the facts and meets the standard. You can apply with your general resume, or not apply for this job.",
  "AI 试了多次仍未达标，继续改写容易产生弱相关或空泛内容。你可以直接使用通用简历继续投递，或者不继续投递这个岗位。":
    "After several attempts the resume is still below the standard. Further rewriting would risk generic or irrelevant content. You can apply with your general resume, or not apply for this job.",
  "多次尝试后，仍没有得到一份事实可靠、达到标准的针对性简历":
    "After several attempts there is still no tailored resume that is true to the facts and meets the standard",
  "现有经历与这个岗位的匹配度太低，无法在不编造事实的前提下生成可信的针对性简历。你可以直接使用通用简历继续投递，或者不继续投递这个岗位。":
    "Your experience is too far from this job to write a credible tailored resume without making things up. You can apply with your general resume, or not apply for this job.",
  "这次没有成功把你提供的文件内容写入简历，当前草稿未修改。":
    "The content of your file could not be added to the resume. The draft was not changed.",
  "这次没有从你提供的文件中提取到可安全写入的内容，当前草稿未修改。":
    "Your file had no content that can safely be added. The draft was not changed.",
  "请确认文件已成功附加，并说明文件对应的经历和需要修改的部分。":
    "Check that the file is attached, and say which experience it belongs to and what to change.",
  "“{numbers}”在你的经历里没有出处，这处修改没有保存。请先在聊天中补充这条事实，或换成经历里已有的数字。":
    "“{numbers}” is not in your experience, so this change was not saved. Add the fact in the chat first, or use a number from your experience.",
  "已根据你提供的文件完成修改": "The changes from your file are done",
  "已按你提供的内容完成修改": "The changes from what you provided are done",
  "收到，我不会补写不存在的经历。已仅基于现有内容完成修改":
    "Understood, I will not add experience you do not have. The changes use only what is there",
  "本轮修改已完成": "The changes are done",
  "收到，我不会补写不存在的经历，草稿保持原样":
    "Understood, I will not add experience you do not have. The draft stays as it was",
  "这次没有改动简历，草稿保持原样": "The resume was not changed. The draft stays as it was",
  "，但当前简历尚未达标。": ", but the resume is still below the standard.",
  "当前简历尚未达标。": "The resume is still below the standard.",
  "当前简历已通过机械与事实门槛；警告：目标岗位的关键能力仍缺少可核验的经历支持，你已选择跳过该警告。可以预览、保存和导出。":
    "The resume passed the layout and fact checks. Warning: a key skill of the job is still not covered by your experience; you chose to skip this warning. You can preview, save and export it.",
  "当前简历已通过机械与事实门槛；由于使用了低相关但真实的内容完成篇幅，岗位定向证据有限。可以预览、保存和导出。":
    "The resume passed the layout and fact checks. Some of it is true but less relevant to fill the page, so evidence for this job is limited. You can preview, save and export it.",
  "当前简历已全部达标，可以预览、保存和导出。": "The resume meets the standard. You can preview, save and export it.",
  "缺口：": "Still missing: ",
  "可以在聊天中补充真实的做法、范围、交付物或结果。":
    "You can add real methods, scope, deliverables or results in the chat.",
  "需要现在就用的话，可以在预览上方点保存或导出，确认这些原因后照样能用。":
    "If you need it now, choose save or export above the preview. You can use it after confirming these reasons.",
  "部分经历要点的最后一行仍过短，需要补充更具体的方法、范围、交付物或结果":
    "the last line of some bullets is too short and needs more specific methods, scope, deliverables or results",
  "现有内容还不足以形成完整的一页简历，需要补充更具体的工作内容或成果":
    "there is not enough content for a full page; add more specific work or results",
  "当前内容超过一页，需要继续精简低相关或重复内容":
    "the content is longer than one page; less relevant or repeated parts need to go",
  "目标岗位的关键能力仍缺少可核验的经历支持": "a key skill of the job is not covered by your experience",
  "你提供的材料尚未完整写入对应经历": "your material is not yet fully part of the experience it belongs to",
  "部分核心经历的内容还不够完整": "some main experiences are incomplete",
  "有的经历还没有写成要点": "some experiences have no bullet points yet",
  "部分高相关经历还没有达到应有的内容深度，需要按当前岗位重新分配正文行数":
    "some highly relevant experiences are too short for this job; the lines need to be distributed again",
  "补写内容仍需要你确认": "added content is waiting for your confirmation",
  "仍有内容需要继续修改": "some content still needs work",
  "已停止追问并保留当前草稿。由于现有事实不足，这份简历尚未达到交付门槛。":
    "I stopped asking and kept the draft. There are not enough facts, so this resume is still below the standard.",
  "自动写作已停止并保留当前最好草稿。这份简历尚未达到交付门槛。":
    "Automatic writing stopped and the best draft was kept. This resume is still below the standard.",
  "目前未达标：": "Below the standard for now: ",
  "目前": "For now: ",
  "，暂时不能保存或导出。": "; it cannot be saved or exported yet. ",
  "可以在聊天中让助手按现有材料继续完成。": "Ask the assistant in chat to finish it with what is there.",
  "可以在预览中修改要点，或点预览里的“适应页面”让版面更匀称；想起新的真实经历时，再在聊天中补充。":
    "Edit the bullets in the preview, or use “Fit to page” there for a more balanced page. Add new real experience in chat when you remember some.",
  "请补充一个尚未写入的具体事实；如果没有更多事实，也请直接说明。":
    "Add one specific fact that is not in yet. If there are no more facts, just say so.",
  // An edit of a draft whose facts changed since it was written.
  "这份简历写好以后，它用到的资料有变化：": "Data this resume uses has changed since it was written: ",
  "经历「{name}」的标题改过。": "The title of “{name}” changed. ",
  "经历「{name}」的公司或组织改过。": "The company or organization of “{name}” changed. ",
  "经历「{name}」的角色改过。": "The role of “{name}” changed. ",
  "经历「{name}」的地点改过。": "The location of “{name}” changed. ",
  "经历「{name}」的起止时间改过。": "The dates of “{name}” changed. ",
  "经历「{name}」的分类改过。": "The category of “{name}” changed. ",
  "经历「{name}」的正文改过。": "The text of “{name}” changed. ",
  "经历「{name}」已归档、删除或暂时不可用。": "“{name}” was archived or deleted, or cannot be used right now. ",
  "新增了教育经历「{name}」。": "Education was added: “{name}”. ",
  "岗位「{name}」的内容改过。": "The job “{name}” changed. ",
  "点“用最新资料重新生成”，助手会按现在的资料重写。不想重写，也可以在预览里手动修改。":
    "Choose “Write it again with the latest data” to have it rewritten. Or edit it by hand in the preview.",
  "简历里的联系方式已换成最新的个人信息。": "The contact details in the resume now match your profile. ",
  "其他内容没有改动。": "Nothing else changed. ",
  "【需要补充事实】": "More facts needed: ",
  "【帮你一起回忆】": "Let us remember together. ",
  "【继续补充】": "Anything else? ",
  "如果你愿意补充，请直接告诉我对应的真实情况；如果不需要补充，也请直接说不需要，我会跳过补充并进入最终收尾。":
    " If you want to add something, tell me what really happened. If not, just say so and I will finish the resume.",
  "如果你希望一起回忆，可以看看下面这些岗位场景，告诉我哪些是你确实做过的；没有做过的直接说没有：":
    "Look at these situations from the job and tell me which ones you really did; say no for the others:",
  "如果其中有做过的，请补充当时的对象、范围、方法、交付物或结果；如果都没有，直接说没有即可，我不会要求再次确认。":
    "For those you did, add who it was for, the scope, methods, deliverables or results. If there are none, just say so; I will not ask again.",
  "我已经把这次补充写进当前简历。你还有其他想补充的真实事实或材料吗？有的话请直接告诉我；如果没有，直接说没有，我会进入最终收尾。":
    "Your addition is now in the resume. Do you have more real facts or material? If so, tell me. If not, just say so and I will finish the resume.",
  "任务已建立，马上开始。": "The task is ready and starts now.",
  "请在浏览器里核对内容并自己点提交，然后到「后台任务」页选择「已投递」或「标记为未投递」。":
    "Check the form in the browser and submit it yourself, then choose “Applied” or “Mark as not submitted” on the Background tasks page.",
};
