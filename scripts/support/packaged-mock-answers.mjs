import {
  COMPANY, DOCX_MARK, EMAIL, interviewMail, JOB, PDF_MARK, PERSON, PHONE, WAITING_JOB,
} from "./packaged-fixtures.mjs";
import { call, generateResume } from "./packaged-mock-resume.mjs";

export const MAIL = interviewMail();
export const ASK = {
  hello: "打包检查：请回一句话",
  pdf: "打包检查：把附件里的工作经历导入经历仓库",
  docx: "打包检查：把附件里的项目经历导入经历仓库",
  job: `打包检查：保存这个岗位\n${JOB}`,
  match: "打包检查：分析我和这个岗位的匹配度",
  resume: "打包检查：用经历仓库为这个岗位生成简历",
  mail: `打包检查：根据这封邮件更新投递记录\n${MAIL.text}`,
  form: "打包检查：填写浏览器里打开的申请表",
  waiting: `打包检查：再保存一个岗位\n${WAITING_JOB.text}`,
  again: "打包检查：重启后再回一句话",
};
export const REPLY = { hello: "测试模型已收到。", again: "重启后测试模型仍可用。", form: "申请表已填好，请逐项审核后自己提交。" };
/** What the model writes into the form on the test page. */
export const FORM_VALUES = { 姓名: PERSON, 手机: PHONE, 邮箱: EMAIL, 自我评价: "五年后端经验，负责过订单中台拆分。" };

/** The next step of the fixed script, from what the conversation holds since the last request. */
export function respond(input, seen) {
  if (input.tools?.some((tool) => tool.function?.name === "confirm_connection")) {
    return call("confirm_connection", { ready: true });
  }
  const messages = input.messages;
  const asked = messages.findLastIndex((message) =>
    message.role === "user" && Object.values(ASK).some((text) => textOf(message).includes(text)));
  if (asked < 0) return { text: "好的。" };
  const kind = Object.keys(ASK).find((name) => textOf(messages[asked]).includes(ASK[name]));
  const later = messages.slice(asked + 1);
  const results = later.filter((message) => message.role === "tool").map(toolResult);
  const called = later.flatMap((message) => message.tool_calls ?? []).map((item) => item.function.name);
  switch (kind) {
    case "hello": case "again": return { text: REPLY[kind] };
    case "pdf": case "docx": return importFile(kind, results, seen);
    case "job": return results.length ? { text: "岗位已整理好，请在卡片中确认。" } : importJob({
      title: "后端开发工程师", company: COMPANY, text: JOB,
    }, [["熟悉 Go 或 Java，了解微服务与消息队列（Kafka/RocketMQ）", ["Go", "Kafka", "微服务"]], ["熟悉 MySQL、Redis", ["MySQL", "Redis"]]]);
    case "waiting": return results.length ? { text: "岗位已整理好，请在卡片中确认。" }
      : importJob(WAITING_JOB, [["熟悉支付渠道与对账", ["支付"]], ["熟悉 MySQL", ["MySQL"]]]);
    case "match": return matchJob(results, seen);
    case "mail": return readMail(called, results);
    case "form": return fillForm(called, results, later.some((message) =>
      message.role === "user" && textOf(message).includes("浏览器写权限已授予")));
    default: return generateResume(results, seen);
  }
}

function importFile(kind, results, seen) {
  if (results.length === 0) return call("list_selected_files", {});
  if (results.length === 1) return call("parse_selected_file", { fileId: results[0].files.at(-1).id });
  if (results.length > 2) return { text: "经历已整理好，请在卡片中确认。" };
  const text = results[1].text ?? String(results[1]);
  seen.parsed[kind] = text;
  const sentences = text.split("\n").map((line) => line.trim()).filter((line) => line.endsWith("。"));
  const studies = sentences.filter((line) => line.startsWith("主修课程"));
  const content = sentences.filter((line) => !studies.includes(line)).join("\n");
  const work = kind === "pdf";
  return call("prepare_experience_import", {
    sourceType: "file", sourceLabel: work ? "work-experience.pdf" : "project-experience.docx",
    profile: work ? {
      fullName: { value: PERSON, confidence: "high" }, phone: { value: PHONE, confidence: "high" },
      contactEmail: { value: EMAIL, confidence: "high" }, location: { value: "深圳", confidence: "high" },
    } : {},
    candidates: [work
      ? { category: "work", title: "后端开发工程师", organization: `${PDF_MARK}（虚构）`, role: "后端开发工程师",
        startDate: "2022-07", endDate: "present", content, tags: ["Go", "Kafka"] }
      : { category: "project", title: DOCX_MARK, organization: "开源个人项目", role: "作者",
        startDate: "2021-03", endDate: "2021-12", content, tags: ["Go", "Redis"] },
    ...studies.map((line) => ({
      category: "education", title: "海岭大学（虚构）", organization: "计算机科学与技术", role: "本科",
      location: "广州", startDate: "2018-09", endDate: "2022-06", content: line,
    }))],
  });
}

function importJob(job, requirements) {
  return call("prepare_jd_import", {
    rawText: job.text, title: job.title, company: job.company, targetRole: job.title, sourceKind: "pasted",
    requirements: requirements.map(([text, keywords]) => ({
      text, keywords, category: "skill", importance: "high", v2Importance: "must_have", v2Category: "technology",
    })),
  });
}

/** Reads the job and the experiences and quotes a sentence for every requirement one of them meets. */
function matchJob(results, seen) {
  if (!results.length) {
    return { toolCalls: [{ name: "search_jds", args: { limit: 50 } }, { name: "search_experiences", args: { limit: 100 } }] };
  }
  const job = results.find((result) => result?.requirements && result.id);
  if (!job) {
    const jobId = results[0].items.find((item) => item.company === COMPANY).id;
    return { toolCalls: [{ name: "get_jd", args: { jdId: jobId } },
      ...results[1].items.map((item) => ({ name: "get_experience", args: { experienceId: item.id } }))] };
  }
  if (seen.matched) return { text: "匹配报告在上面的卡片里。" };
  seen.matched = true;
  const experiences = results.filter((result) => result?.currentRevision);
  const highlights = job.requirements.flatMap(({ id, text }) => {
    const word = /Kafka|MySQL/u.exec(text)?.[0];
    const found = experiences.find((item) => item.currentRevision.content.includes(word));
    const sourceQuote = found?.currentRevision.content.split("\n").find((line) => line.includes(word));
    return sourceQuote ? [{ requirementId: id, summary: `有 ${word} 经历`, evidence: [{
      experienceId: found.id, revisionId: found.currentRevision.id,
      revisionContentHash: found.currentRevision.revisionHash, sourceQuote,
    }] }] : [];
  });
  return call("prepare_match_analysis", {
    jdId: job.id, highlights, coverageRatio: 1, evidenceCompleteness: 1,
    gaps: job.requirements.filter(({ id }) => !highlights.some((item) => item.requirementId === id)).map(({ id }) => ({
      requirementId: id, explanation: "经历里没有写到", suggestion: "如果做过，请补充具体做了什么",
    })),
    dimensions: ["skills", "experience", "education", "overallImpression"].map((dimension) => ({
      dimension, score: 86, rationale: "与保存的经历相符",
    })),
    usedExperiences: experiences.map((item) => ({
      experienceId: item.id, revisionId: item.currentRevision.id, contentHash: item.currentRevision.revisionHash,
    })),
  });
}

function readMail(called, results) {
  if (!called.length) return call("search_tracked_applications", {});
  if (called.includes("prepare_mail_tracker_update")) return { text: "请在卡片中核对面试时间。" };
  const { applicationRef } = results[0].items.find((item) => item.companyName === COMPANY);
  return call("prepare_mail_tracker_update", {
    applicationRef, change: "interview_invited", evidenceQuotes: MAIL.quotes,
    interview: { interviewType: "video", startsAt: MAIL.startsAt, timeQuote: MAIL.timeQuote,
      durationMinutes: 40, locationOrLink: MAIL.link, interviewer: MAIL.interviewer },
  });
}

/** Reads the page, asks for permission to write, fills what it knows and leaves sending to the user. */
function fillForm(called, results, allowed) {
  if (!called.length) return call("extract_page", {});
  if (!called.includes("request_write_access")) return call("request_write_access", { reason: "用我的资料填写这份申请表" });
  if (!allowed) return { text: "请在卡片中确认，我再填写。" };
  if (called.includes("browser_start_review")) return { text: REPLY.form };
  if (called.includes("browser_fill_field")) return call("browser_start_review", {});
  const list = results.find((result) => typeof result === "string" && result.startsWith("以下是页面可操作元素"));
  if (!list) return called.includes("browser_tag_elements") ? { text: "没有读到表单。" } : call("browser_tag_elements", {});
  const fields = JSON.parse(list.slice(list.indexOf("\n") + 1));
  return { toolCalls: fields.filter((field) => FORM_VALUES[field.label?.trim()]).map((field) => ({
    name: "browser_fill_field", args: { fillId: field.fillId, value: FORM_VALUES[field.label.trim()] },
  })) };
}

function textOf(message) {
  return typeof message.content === "string"
    ? message.content : (message.content ?? []).map((part) => part.text ?? "").join("");
}

function toolResult(message) {
  const text = textOf(message);
  try { return JSON.parse(text); } catch { return text; }
}
