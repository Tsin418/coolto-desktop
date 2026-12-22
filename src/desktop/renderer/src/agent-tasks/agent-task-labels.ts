import type { AgentTaskView } from "@desktop/types";

const STATUS_LABELS: Record<AgentTaskView["status"], string> = {
  draft: "草稿",
  awaiting_consent: "等待授权",
  queued: "待运行",
  running: "运行中",
  waiting: "等待中",
  paused: "已暂停",
  completed: "已完成",
  partially_completed: "部分完成",
  failed: "失败",
  canceled: "已取消",
  expired: "已过期",
};

const WAITING_LABELS: Record<string, string> = {
  timer: "等待本机时间",
  external_event: "等待外部事件",
  approval: "等待审批",
  takeover: "等待用户接管",
  answer: "等待用户回答",
};
const ACTION_STATUS_LABELS: Record<string, string> = {
  succeeded: "成功", partial: "部分成功", blocked: "已阻止",
  uncertain: "结果待核验", failed: "失败",
  allow: "允许", block: "阻止", ask: "需要确认",
  pending: "待处理", delivered: "已收到", acknowledged: "已处理", dead_letter: "未能处理",
};

/** What a grant allows, in the words of the approval card. */
const SCOPE_LABELS: Record<string, string> = {
  "browser.read": "读取授权网页", "browser.control": "控制授权网页",
  "browser.write": "填写授权网页", "browser.submit": "确认后提交表单",
  "browser.download": "下载文件", "browser.review": "审核填写字段",
  "browser.request_access": "请求填写权限",
  "task.lifecycle": "暂停或结束任务",
  "jobs.search": "搜索岗位", "jobs.evaluate": "评估岗位",
  "tracker.application.read": "读取投递候选",
  "tracker.application.create": "确认后创建投递记录",
  "tracker.application.update": "确认后更新投递状态",
  "tracker.interview.update": "确认后更新面试日程",
  "resume.read": "读取已选简历", "jd.read": "读取 JD", "jd.write": "确认后保存 JD",
  "experience.read": "读取经历证据", "application.loop.read": "读取当前投递上下文",
  "follow_up.write": "记录跟进草稿", "briefing.write": "记录面试简报",
  "strategy.read": "读取投递统计", "strategy.write": "记录策略建议",
  "risk.write": "记录风险与截止提示", "reminder.prepare": "准备 App 提醒",
  "mail.read": "读取已授权求职邮件", "mail.classify": "分类求职邮件",
  "answers.read": "读取已确认常用答案", "answers.prepare": "准备常用答案确认",
};

const ACTIVITY_LABELS: Record<string, string> = {
  "timer.ready": "到了约定的时间", "system.run_interrupted": "App 关闭，运行中断",
  "approval.accepted": "你接受了确认卡", "approval.rejected": "你拒绝了确认卡",
  "approval.failed": "确认后没能执行", "approval.answered": "你回复了确认卡",
  "system.approval_card_lost": "App 重启后重新请你确认",
  "user.takeover": "你接管了浏览器", "user.returned_control": "你把浏览器交还给 Agent",
  "browser.captcha.detected": "页面要求人机验证",
  grant_revoked: "授权已撤销", grant_inactive: "授权已过期", grant_missing: "没有有效授权",
  site_policy_blocked: "这个网站不允许此操作", domain_blocked: "网站在禁止名单中",
  domain_not_allowed: "网站不在授权范围内", invalid_target_origin: "页面地址无效",
  scope_not_granted: "操作不在授权范围内", stage_scope_not_granted: "当前阶段不允许此操作",
  page_access_required: "还没有得到操作这个页面的允许",
  stage_transition_missing: "当前阶段不允许此操作",
  fresh_observation_required: "需要先重新读取页面", human_required: "需要你来完成",
  unattended_not_granted: "没有授权无人值守", browser_access_unavailable: "浏览器操作权限不可用",
  browser_target_changed: "页面已变化", run_inactive_before_execution: "任务已停止",
};

const TOOL_LABELS: Record<string, string> = {
  extract_page: "读取网页", browser_snapshot: "查看页面", browser_query_elements: "查找页面元素",
  browser_wait_for: "等待页面", browser_navigate: "打开网页", browser_new_tab: "新建标签页",
  browser_select_tab: "切换标签页", browser_close_tab: "关闭标签页", browser_go_back: "后退",
  browser_go_forward: "前进", browser_reload: "刷新页面", browser_download: "下载文件",
  browser_tag_elements: "识别表单字段", browser_fill_field: "填写字段",
  browser_select_option: "选择选项", browser_set_checked: "勾选选项",
  browser_click_element: "点击页面元素", browser_scroll_to: "滚动页面",
  browser_hover: "悬停页面元素", browser_keypress: "按键", browser_drag: "拖动页面元素",
  browser_upload_file: "上传文件", browser_upload_frozen_resume: "上传简历",
  browser_upload_delivery_resume: "上传简历", browser_upload_library_resume: "上传简历",
  browser_start_review: "请你核对填写内容",
  browser_submit: "提交申请", fetch_job_source: "读取岗位来源", request_write_access: "请求填写权限",
};

export function taskStatusLabel(status: AgentTaskView["status"]): string {
  return STATUS_LABELS[status];
}

export function waitingReasonLabel(reason: string): string {
  return WAITING_LABELS[reason] ?? reason;
}

export function actionStatusLabel(status: string): string {
  return ACTION_STATUS_LABELS[status] ?? status;
}

export function scopeLabel(action: string): string {
  return SCOPE_LABELS[action] ?? "其他受控应用动作";
}

export function toolLabel(tool: string): string {
  return TOOL_LABELS[tool] ?? "其他操作";
}

/** Events and refusals in words; an unknown mail event still says what it is about. */
export function activityLabel(item: { kind: string; title: string }): string {
  if (item.kind === "receipt") return toolLabel(item.title);
  if (item.title.startsWith("mail.")) return "收到求职邮件事件";
  return ACTIVITY_LABELS[item.title] ?? (item.kind === "policy" ? "操作被阻止" : "任务事件");
}

/** Why an action did not go through; undefined when the status already says it. */
export function actionProblemLabel(code: string | null): string | undefined {
  if (!code) return undefined;
  if (code === "submission_confirmation_uncertain") return "没有看到网站的成功提示";
  if (code === "submission_not_attempted") return "没有点击提交";
  if (code.endsWith("_before_receipt")) return "任务在操作完成前停止了";
  return ACTIVITY_LABELS[code];
}
