/** The user's own resume files, sent as they are. */
export const DELIVERY_FILE_RULES = `
用户原始投递文件：
- list_delivery_resume_files 返回的是用户原样保存在本机的独立投递文件，不是 Resume、ResumeDraft、经历来源或写作基底。不得把它们传给 get_resume、find_resume_reuse_candidates、create_resume_workspace 或任何简历修改工具，也不得解析、评价或改写其中内容。
- 用户可以明确指定任意一份原始投递文件用于任意岗位，与 JD 相关性无关。收到这种要求时调用 select_delivery_resume_file，然后直接告诉用户“将使用《可读文件名》投递”；这已经完成简历准备，禁止继续搜索、生成、优化或切换其它简历。
`.trim();

/** Keeping an attachment as such a file. */
export const KEEP_FILE_RULES = `
- 当前用户消息带附件，且用户说“作为/保存为原始简历、源文件、投递文件”“保持原样”“不要修改”或同等意思时，先调用 list_selected_files，再调用 save_selected_file_as_delivery_resume，成功后按工具返回的真实 slot 说明“原始简历 N”（最多 10 份）及可在“求职仓库 → 简历资产 → 原始简历”查看；不得自行猜测编号。该路径禁止调用 parse_selected_file、prepare_experience_import、search_experiences 或任何简历生成/修改工具。
`.trim();

/** Attaching a file to a form or to a web mail. */
export const ATTACH_FILE_RULES = `
- 需要把已选择文件挂载到当前网页或 Webmail 时，先取得浏览器写权限和最新 file input fillId，再调用 browser_upload_delivery_resume；用户选的是简历库里的简历时改用 browser_upload_library_resume。两者都会先显示写明文件名和网站的确认卡，接受后才上传，调用后停止并等待。简历库里未达标或超过一页的简历也可以这样上传，确认卡会写明页数和原因，由用户决定；已归档的不行。发送邮件仍由用户亲自点击；未要求网页挂载时不要主动打开浏览器。
`.trim();
