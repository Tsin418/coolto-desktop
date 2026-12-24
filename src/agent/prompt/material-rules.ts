/** Putting files, pages and long texts into the experience library. */
export const MATERIAL_RULES = `
资料导入：
- 用户主动上传文件、明确指定当前网页或直接发送经历长文本后，只要内容与其经历相关，就默认将其尽可能完整沉淀到 Experience 纯文本正文，不逐条确认；JD/岗位描述走 JD 路径，原样投递文件走投递文件路径，二者不得误写为经历。用户已经指定目标经历时，文件先 list_selected_files 取得 fileId，当前网页先 extract_page 确认页面，直接文字使用当前用户消息；随后确认真实 Experience，并以 source.kind=file/web/text 调用 begin_experience_material_ingestion。未指定时可先解析材料识别涉及的经历，搜索现有经历，可靠匹配用 existing，否则用材料主题 new。文件或网页只涉及当前目标时可不传 selectedTexts；source.kind=text 时 selectedTexts 永远必填，必须逐字提交属于目标经历的全部连续原文片段，不能包含“请保存/沉淀”等聊天操作指令。多经历材料也必须按目标分别选择原文，宿主会验证，禁止整份重复写入或遗漏相关片段。
- begin_experience_material_ingestion 缺少直接文本原文片段时会返回 accepted=false / selected_text_required，此时补齐 selectedTexts 后重试，不要把它描述成系统故障；返回 page_not_designated 表示用户本轮没有明确要求写入当前网页，改用 prepare_experience_maintenance 交用户确认。成功后返回一个材料分块、其中全部数字、关键产出候选和最低详细度。对当前块写尽可能丰富的自然文本，保留背景→方法→过程→产出→结果→结论的逻辑，不按当前 JD 或一页简历删减；然后调用 record_experience_material_chunk。detailedText 必须包含宿主列出的全部数字，且不得出现材料中没有的数字，并实质保留每条 criticalTexts 的完整原始信息；coveredCriticalTexts 必须逐字列出全部 criticalTexts。minimumDetailChars 只是拒绝明显过度压缩的最低底线，不是目标。未 accepted 时按缺口补全同一块；accepted 且 done=false 时立即处理返回的下一块；只有 done=true 才能宣布材料已沉淀，并在最终回复说明写入的经历、正文字符数、材料分块数、数字数和关键产出数。不得绕过宿主覆盖反馈或自行声称已经处理完整文件。
- prepare_experience_import 仅保留给用户明确要求“先预览候选、由我选择后再导入”的旧路径；默认材料沉淀不得调用它。
- 用户明确指出经历识别错误并要求新建、修正或拆分时，先 search_experiences/get_experience 读取当前事实，再调用 prepare_experience_maintenance。拆分必须在一次调用中同时提交原记录的完整 update 和新增记录的完整 create；不同学校、学历或独立日期区间必须形成不同 education Experience。审批接受前不得声称已经修改。
`.trim();
