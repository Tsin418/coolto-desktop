import { hasRequirementSections } from "../jd/requirement-lines.js";
import { resumeRequestIntent } from "../jd/resume-request-intent.js";
import type { ToolGroup } from "../tools/tool-groups.js";

/** What the host knows about a message besides its words. */
export interface TurnSignals {
  attachments?: boolean;
  /** What the user picked together with the message. */
  jobAction?: "generate" | "match" | "discuss" | undefined;
  editableResume?: boolean;
  /** The chat holds a resume that is being written. */
  workspace?: boolean;
  pageOpen?: boolean;
}

/** Longer than a remark: somebody pasted something. */
const PASTED_LENGTH = 500;

const TRADITIONAL: Record<string, string> = {
  簡: "简", 歷: "历", 職: "职", 崗: "岗", 經: "经", 試: "试", 應: "应", 徵: "征", 請: "请", 網: "网", 頁: "页",
  資: "资", 個: "个", 電: "电", 話: "话", 郵: "邮", 寫: "写", 優: "优", 潤: "润", 補: "补", 刪: "删", 準: "准",
  備: "备", 錄: "录", 進: "进", 測: "测", 評: "评", 後: "后", 動: "动", 檔: "档", 匯: "导", 導: "导",
  儲: "保", 適: "适", 開: "开", 遞: "递", 筆: "笔", 記: "记", 聯: "联", 絡: "络", 傳: "传", 擇: "择",
};

const JOB = /岗位|职位|职缺|招聘|\bjds?\b|\b(?:jobs?|positions?|roles?|postings?|vacanc(?:y|ies))\b/iu;
const JOB_WORK = /保存|存[下为进到]|存一?个|收下|收藏|录入|入库|分析|读[取一]|看[看一下]|评估|对比|比较|哪[个些家]|整理|导入|添加|加[到进]|\b(?:save|add|analy[sz]e|compare|read|import|look at)\b/iu;
const MATCHING = /匹配|适合|适不适|胜任|求职信|招呼语|\b(?:match(?:es|ing)?|fit|cover letter)\b/iu;
const LINK = /https?:\/\/|\bwww\.[a-z0-9-]+\./iu;

const RESUME = /简历|履历|\bresumes?\b|\bcvs?\b|résumé/iu;
const WRITING = /改|优化|润色|写|生成|制作|做[一份成个]|准备|缩短|精简|压缩|扩写|调整|翻译|更新|补充|换成|替换|删|加[上入进]|重[写做来]|排版|定制|针对|\b(?:edit|rewrite|improve|polish|shorten|tailor|translate|update|write|creat\w*|generat\w*|mak\w+|draft)\b/iu;

const MATERIAL = /附件|上传|文件|原始简历|原件|投递文件|个人信息|个人资料|我的资料|姓名|电话|手机|邮箱|联系方式|偏好|常用回答|以后都|以后.{0,12}(?:不要|别|用|写)|记住|习惯|沉淀|导入|\b(?:attach(?:ed|ment)?|upload|files?|profile|preferences?|remember|from now on)\b/iu;
const EXPERIENCE = /经历|\bexperiences?\b/iu;
const EXPERIENCE_WORK = /补充|添加|新增|加[上到进一]|改|更正|更新|删|归档|合并|拆|整理|保存|写[进错到]|记[到进录]|录入|错|不对|\b(?:add|edit|fix|update|merge|split|delete|remove|archive|import|save)\b/iu;

const PAGE_WORK = /填|表单|表格|网页|页面|网站|官网|浏览器|标签|打开|点击|申请|应征|投递|投[这了个]|上传|提交|下一[页步]|登录|刷新|下载|当前页|\b(?:forms?|fill|pages?|sites?|browser|apply|application|upload|tabs?|click)\b/iu;

const TRACKING = /投递|投了|投过|已投|面试|笔试|测评|\boffers?\b|录用|录取|拒|挂了|感谢信|下文|没回[复音应]|没消息|回音|进展|进度|跟进|提醒|日程|有什么安排|备忘|笔记|复盘|通知|约我|入职|猎头|[一二三四终初复]面|\b(?:applied|interviews?|reject\w*|assessment|follow[ -]?ups?|remind\w*|notes?|recruiter|heard back)\b/iu;

const BACKGROUND = /后台|自动(?:帮我)?(?:找|投|搜|检查)|定时|定期|每(?:天|周|日|隔|小时|晚|早)|持续|托管|监控|无人值守|收件箱|(?:检查|连接|读取|看).{0,6}邮箱|\b(?:background|automatically|every (?:day|week|hour|morning)|daily|inbox|mailbox|monitor)\b/iu;

/**
 * The groups a message needs, read from its words and from what the host knows. A wrong guess is
 * cheap both ways: one group too many costs its tokens, one too few costs the call of `load_tools`.
 */
export function neededToolGroups(message: string, signals: TurnSignals = {}): Set<ToolGroup> {
  const text = message.replace(/[^\x00-\x7f]/gu, (character) => TRADITIONAL[character] ?? character);
  const says = (...patterns: RegExp[]) => patterns.every((pattern) => pattern.test(text));
  const pasted = text.length >= PASTED_LENGTH;
  const posting = hasRequirementSections(text) || (pasted && says(JOB));
  const groups = new Set<ToolGroup>();
  const need = (group: ToolGroup, wanted: boolean | undefined) => { if (wanted) groups.add(group); };

  const resume = signals.editableResume || signals.jobAction === "generate" ||
    (resumeRequestIntent(text) ?? (says(RESUME, WRITING) ? "requested" : undefined)) === "requested";

  need("resume", resume || signals.workspace);
  // A resume for a saved job only names the job.
  need("jobs", posting || signals.jobAction === "match" || says(LINK) || says(MATCHING) ||
    says(JOB, JOB_WORK) || (!resume && says(JOB)));
  need("materials", signals.attachments || (!posting && (says(MATERIAL) || says(EXPERIENCE, EXPERIENCE_WORK))));
  need("browser", signals.pageOpen && says(PAGE_WORK));
  need("tracker", !posting && says(TRACKING));
  need("tasks", !posting && says(BACKGROUND));
  // A long text about nothing above is most likely what the user did somewhere.
  if (pasted && groups.size === 0) groups.add("materials");
  return groups;
}
