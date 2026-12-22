import { createServer } from "node:http";

import { COURSES, DOCX_MARK, EDUCATION_LINE, EMAIL, JOB, PDF_MARK, PERSON, PHONE } from "./packaged-fixtures.mjs";

export const MOCK_KEY = "sk-packaged-check-7f3a91";
export const MOCK_MODEL = "packaged-check-model";
export const ASK = {
  hello: "打包检查：请回一句话",
  pdf: "打包检查：把附件里的工作经历导入经历仓库",
  docx: "打包检查：把附件里的项目经历导入经历仓库",
  job: `打包检查：保存这个岗位\n${JOB}`,
  resume: "打包检查：用经历仓库为这个岗位生成简历",
  again: "打包检查：重启后再回一句话",
};
export const REPLY = { hello: "测试模型已收到。", again: "重启后测试模型仍可用。" };

/**
 * An OpenAI-compatible model on this computer that follows a fixed script. It copies facts out
 * of the tool results the app sends, so a file the app cannot read cannot pass by luck.
 */
export async function startMockModel() {
  const seen = { keys: new Set(), requests: 0, parsed: {}, unexpected: [], notes: [], messages: [] };
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    if (!request.url?.endsWith("/chat/completions")) {
      seen.unexpected.push(`${request.method} ${request.url}`);
      response.writeHead(404).end("{}");
      return;
    }
    seen.requests += 1;
    seen.keys.add((request.headers.authorization ?? "").replace(/^Bearer /u, ""));
    const input = JSON.parse(body);
    let answer;
    try { answer = respond(input, seen); } catch (error) {
      seen.notes.push(`script error: ${error.stack}`);
      answer = { text: `测试模型出错：${error.message}` };
    }
    // Without the long system prompt: what a failed run needs to be understood from its artifact.
    seen.messages.push({ request: seen.requests, answer, messages: input.messages.filter((item) => item.role !== "system") });
    seen.notes.push(`#${seen.requests} ${JSON.stringify(answer).slice(0, 400)}`);
    stream(response, input, answer, seen.requests);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return {
    seen,
    baseUrl: `http://127.0.0.1:${server.address().port}/v1`,
    close: () => new Promise((done) => { server.close(done); server.closeAllConnections(); }),
  };
}

function respond(input, seen) {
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
  if (kind === "hello" || kind === "again") return { text: REPLY[kind] };
  if (kind === "pdf" || kind === "docx") return importFile(kind, results, seen);
  if (kind === "job") return results.length ? { text: "岗位已整理好，请在卡片中确认。" } : importJob();
  return generateResume(messages, results, seen);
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

function importJob() {
  const requirement = (text, keywords) => ({
    text, keywords, category: "skill", importance: "high", v2Importance: "must_have", v2Category: "technology",
  });
  return call("prepare_jd_import", {
    rawText: JOB, title: "后端开发工程师", company: "星河科技（虚构）", targetRole: "后端开发工程师", sourceKind: "pasted",
    requirements: [
      requirement("熟悉 Go 或 Java，了解微服务与消息队列（Kafka/RocketMQ）", ["Go", "Kafka", "微服务"]),
      requirement("熟悉 MySQL、Redis", ["MySQL", "Redis"]),
    ],
  });
}

function generateResume(messages, results, seen) {
  const workspace = results.findLast((result) => result?.candidateId && result.nextAction);
  if (workspace) return continueWorkspace(workspace, seen);
  // The app drops older tool results from the conversation, as it does for a real model.
  const experiences = results.findLast((result) => result?.items?.[0]?.currentContent)?.items;
  seen.jobId = results.findLast((result) => result?.items?.some((item) => item.company))?.items[0].id ?? seen.jobId;
  if (!experiences) {
    return { toolCalls: [
      { name: "search_jds", args: { limit: 50 } }, { name: "search_experiences", args: { limit: 100 } },
    ] };
  }
  const last = results.at(-1);
  if (typeof last === "string" || last.status) return { text: `生成停止：${JSON.stringify(last).slice(0, 300)}` };
  return call("create_resume_workspace", {
    generationStrategy: "tailored", jdId: seen.jobId, language: "zh-CN",
    experiences: experiences.filter((item) => item.category !== "education").map((item) => ({
      experienceId: item.id, tier: item.category === "work" ? "main" : "secondary",
      ...(item.category === "work" ? { localizedPosition: item.role || item.title } : {}),
    })),
    educationCoursework: experiences.filter((item) => item.category === "education").map((item) => ({
      experienceId: item.id, sourceQuote: EDUCATION_LINE.split("。")[0], courses: COURSES,
    })),
  });
}

/** Puts every sentence of the evidence into the page as it stands, one bullet per sentence. */
function continueWorkspace(workspace, seen) {
  const { nextAction } = workspace;
  const base = { candidateId: workspace.candidateId, expectedRevision: workspace.revision };
  seen.workspace = { status: workspace.status, mode: nextAction.mode, layout: workspace.layout, readiness: workspace.readiness };
  if (nextAction.mode === "group_work_units") {
    return call("apply_resume_content", { ...base, workUnits: nextAction.itemTargets.map((target) => ({
      itemId: target.itemId,
      units: target.evidence.map((evidence, index) => ({
        label: `工作单元${index + 1}${evidence.text.slice(0, 8)}`,
        kind: target.sourceExperienceId ? "responsibility" : "skill_group",
        evidenceIds: [evidence.evidenceId],
      })),
    })) });
  }
  if (nextAction.mode === "write_item_lines" && !seen.wroteLines) {
    seen.wroteLines = true;
    return call("apply_resume_content", { ...base, items: nextAction.itemTargets.map((target) => ({
      itemId: target.itemId,
      bullets: (target.availableWorkUnits ?? []).map((unit) => {
        const evidence = unit.evidence
          ?? target.availableEvidence.filter((item) => unit.evidenceIds.includes(item.evidenceId));
        const text = evidence.map((item) => item.text).join("").replace(/。$/u, "");
        return {
          text, origin: "grounded", plannedLines: Math.max(1, Math.ceil(text.length / 52)),
          evidenceIds: evidence.map((item) => item.evidenceId), workUnitIds: [unit.workUnitId ?? unit.id],
        };
      }),
    })) });
  }
  return { text: "简历草稿已保留在本机。" };
}

function call(name, args) {
  return { toolCalls: [{ name, args }] };
}

function textOf(message) {
  return typeof message.content === "string"
    ? message.content : (message.content ?? []).map((part) => part.text ?? "").join("");
}

function toolResult(message) {
  const text = textOf(message);
  try { return JSON.parse(text); } catch { return text; }
}

function stream(response, input, answer, id) {
  const toolCalls = (answer.toolCalls ?? []).map((item, index) => ({
    index, id: `call_${id}_${index}`, type: "function",
    function: { name: item.name, arguments: JSON.stringify(item.args) },
  }));
  const usage = { prompt_tokens: 1000, completion_tokens: 100, total_tokens: 1100 };
  const base = { id: `check-${id}`, created: Math.floor(Date.now() / 1000), model: input.model };
  const finish = toolCalls.length ? "tool_calls" : "stop";
  if (!input.stream) {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ ...base, object: "chat.completion", usage, choices: [{ index: 0, finish_reason: finish,
      message: { role: "assistant", content: answer.text ?? null, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) } }] }));
    return;
  }
  response.writeHead(200, { "content-type": "text/event-stream" });
  const send = (delta, finishReason = null) => response.write(`data: ${JSON.stringify({
    ...base, object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason: finishReason }],
    ...(finishReason ? { usage } : {}),
  })}\n\n`);
  send({ role: "assistant", content: answer.text ?? "" });
  for (const item of toolCalls) send({ tool_calls: [item] });
  send({}, finish);
  response.end("data: [DONE]\n\n");
}
