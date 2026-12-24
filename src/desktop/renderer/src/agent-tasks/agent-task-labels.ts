import type { AgentTaskView } from "@desktop/types";

const STATUS_LABELS: Record<AgentTaskView["status"], string> = {
  draft: "草稿",
  awaiting_consent: "等你确认",
  queued: "还没开始",
  running: "运行中",
  waiting: "等待中",
  paused: "已暂停",
  completed: "已完成",
  partially_completed: "部分完成",
  failed: "失败",
  canceled: "已停止",
  expired: "已到期",
};

const WAITING_LABELS: Record<string, string> = {
  timer: "等下一次检查",
  external_event: "等新消息",
  approval: "等你确认",
  takeover: "等你在浏览器里处理",
  answer: "等你回答",
};

const ACTION_STATUS_LABELS: Record<string, string> = {
  succeeded: "成功", partial: "部分成功", blocked: "已阻止",
  uncertain: "结果待核验", failed: "失败",
  allow: "允许", block: "阻止", ask: "需要确认",
  pending: "待处理", delivered: "已收到", acknowledged: "已处理", dead_letter: "未能处理",
};

/** Activity titles are codes; a task of an older version may still carry any of them. */
const ACTIVITY_LABELS: Record<string, string> = {
  "timer.ready": "到了约定的时间", "system.run_interrupted": "Coolto 关闭，任务中断",
  "approval.accepted": "你同意了", "approval.rejected": "你没有同意",
  "approval.failed": "你同意后没能完成", "approval.answered": "你回复了",
  "system.approval_card_lost": "Coolto 重启后重新请你确认",
  "user.takeover": "你接手了浏览器", "user.returned_control": "你把浏览器交回给任务",
  "browser.captcha.detected": "页面要求人机验证",
  grant_revoked: "任务已停止", grant_inactive: "任务已到期", grant_missing: "任务还没有得到你的同意",
  site_policy_blocked: "这个网站不允许这样做", domain_blocked: "你不让它打开这个网站",
  domain_not_allowed: "这个网站不在你同意的范围里", invalid_target_origin: "页面地址无效",
  scope_not_granted: "你没有同意它做这个", stage_scope_not_granted: "这一步不能做这个",
  page_access_required: "还没有得到操作这个页面的允许",
  stage_transition_missing: "这一步不能做这个",
  fresh_observation_required: "需要先重新读取页面", human_required: "需要你来完成",
  unattended_not_granted: "需要你在场", browser_access_unavailable: "没有拿到浏览器",
  browser_target_changed: "页面已变化", run_inactive_before_execution: "任务已停止",
};

const TOOL_LABELS: Record<string, string> = {
  extract_page: "读取网页", browser_snapshot: "查看页面", browser_query_elements: "查找页面元素",
  browser_wait_for: "等待页面", browser_navigate: "打开网页", browser_new_tab: "新建标签页",
  browser_select_tab: "切换标签页", browser_close_tab: "关闭标签页", browser_go_back: "后退",
  browser_go_forward: "前进", browser_reload: "刷新页面", browser_download: "下载文件",
  browser_tag_elements: "识别表单字段", browser_fill_field: "填写字段", browser_fill_form: "填写表单",
  browser_select_option: "选择选项", browser_set_checked: "勾选选项",
  browser_click_element: "点击页面元素", browser_scroll_to: "滚动页面",
  browser_hover: "悬停页面元素", browser_keypress: "按键", browser_drag: "拖动页面元素",
  browser_upload_file: "上传文件", browser_upload_frozen_resume: "上传简历",
  browser_upload_delivery_resume: "上传简历", browser_upload_library_resume: "上传简历",
  browser_start_review: "请你核对填写内容",
  browser_submit: "提交申请", fetch_job_source: "读取岗位来源", request_write_access: "请求填写权限",
  record_job_lead_evaluation: "给岗位打分", record_inbox_signal: "给邮件分类",
  prepare_jd_import: "整理岗位内容", sync_submission_receipt: "更新投递记录",
};

/** Where the task is, in one short text: a waiting one says what it waits for. */
export function taskStateLabel(
  task: Pick<AgentTaskView, "status" | "waitingReason" | "retired">,
): string {
  if (task.retired) return "已停用";
  const waiting = task.status === "waiting" ? WAITING_LABELS[task.waitingReason ?? ""] : undefined;
  return waiting ?? STATUS_LABELS[task.status];
}

export function actionStatusLabel(status: string): string {
  return ACTION_STATUS_LABELS[status] ?? status;
}

export function toolLabel(tool: string): string {
  return TOOL_LABELS[tool] ?? "其他操作";
}

/** Events and refusals in words; an unknown mail event still says what it is about. */
export function activityLabel(item: { kind: string; title: string }): string {
  if (item.kind === "receipt") return toolLabel(item.title);
  if (item.title.startsWith("mail.")) return "收到求职邮件";
  return ACTIVITY_LABELS[item.title] ?? (item.kind === "policy" ? "没有允许的操作" : "任务有新情况");
}

/** Why an action did not go through; undefined when the status already says it. */
export function actionProblemLabel(code: string | null): string | undefined {
  if (!code) return undefined;
  if (code === "submission_confirmation_uncertain") return "没有看到网站的成功提示";
  if (code === "submission_not_attempted") return "没有点击提交";
  if (code.endsWith("_before_receipt")) return "任务在操作完成前停止了";
  return ACTIVITY_LABELS[code];
}
