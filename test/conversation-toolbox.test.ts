import assert from "node:assert/strict";
import test from "node:test";

import { chatWithAllTools } from "./support/chat-toolbox.js";

const RESUME = "请为岗位「产品经理」生成针对性简历。";
const MAIL = "发件人：HR <hr@example.com>\n主题：面试邀请\n\n周四下午三点面试，请准时参加。";
const has = (chat: ReturnType<typeof chatWithAllTools>, ...names: string[]) => {
  for (const name of names) assert.ok(chat.names().includes(name), `${name} is missing`);
};
const lacks = (chat: ReturnType<typeof chatWithAllTools>, ...names: string[]) => {
  for (const name of names) assert.ok(!chat.names().includes(name), `${name} is not needed`);
};

test("an ordinary message costs a tenth of what it did, and says how to get the rest", async () => {
  const chat = chatWithAllTools();
  const { systemPrompt } = await chat.send("你好，你能帮我做什么？");
  assert.ok(chat.tokens() < 6_000, `${chat.tokens()} tokens`);
  has(chat, "load_tools", "search_jds", "get_resume", "search_tracked_applications");
  lacks(chat, "apply_resume_content", "prepare_jd_import", "browser_snapshot", "prepare_agent_task");
  assert.match(systemPrompt, /按需加载的能力/u);
});

test("no kind of message comes near the old size", async () => {
  const kinds: Array<[text: string, limit: number, signals?: object, page?: string]> = [
    ["https://jobs.example/1 帮我保存这个岗位", 10_000],
    ["匹配一下这个岗位", 10_000, { jobAction: "match" }],
    ["我投了字节的产品经理，帮我记一下", 10_000],
    [MAIL, 8_000],
    ["帮我填这个表单", 12_000, {}, "https://jobs.example/apply"],
    ["帮我整理这份简历", 13_000, { attachments: true }],
    [RESUME, 18_000, { jobAction: "generate" }],
  ];
  for (const [text, limit, signals, page] of kinds) {
    const chat = chatWithAllTools(page ? { page } : {});
    await chat.send(text, signals);
    assert.ok(chat.tokens() < limit, `${text}: ${chat.tokens()} tokens`);
  }
});

test("talk first, then a resume: the tools are there with the message that asks for it", async () => {
  const chat = chatWithAllTools();
  await chat.send("你好");
  lacks(chat, "create_resume_workspace");
  await chat.send(RESUME);
  has(chat, "find_resume_reuse_candidates", "create_resume_workspace", "apply_resume_content", "prepare_profile_update");
  chat.called("create_resume_workspace");
  await chat.send("好的，谢谢");
  has(chat, "apply_resume_content");
});

test("a pasted posting can be saved, then matched, then recorded as sent", async () => {
  const chat = chatWithAllTools();
  await chat.send("产品经理\n岗位职责：\n1. 负责产品规划\n任职要求：\n1. 三年以上产品经验");
  has(chat, "prepare_jd_import");
  chat.called("prepare_jd_import");
  await chat.send("开始吧");
  has(chat, "prepare_match_analysis");
  await chat.send("我已经投了");
  has(chat, "prepare_application_record", "prepare_match_analysis");
});

test("a pasted mail gets the tracker and nothing that could act outside", async () => {
  const chat = chatWithAllTools({ page: "https://jobs.example/apply" });
  await chat.send(MAIL);
  has(chat, "prepare_mail_tracker_update");
  lacks(chat, "load_tools", "request_write_access", "fetch_public_https_text", "prepare_agent_task");

  await chat.send("帮我填这个表单");
  lacks(chat, "request_write_access", "browser_snapshot");
  const refused = chat.toolbox.load(["browser", "tasks", "resume"]);
  assert.deepEqual(refused.loaded, ["resume"]);
  assert.deepEqual(refused.refused.map(({ group }) => group), ["browser", "tasks"]);
  assert.match(refused.refused[0]!.reason, /放过邮件/u);
});

test("the model can ask for a group in the middle of a run", async () => {
  const chat = chatWithAllTools();
  await chat.send("继续");
  lacks(chat, "prepare_experience_import");
  const { loaded, addedToolNames } = chat.toolbox.load(["materials"]);
  assert.deepEqual(loaded, ["materials"]);
  assert.ok(addedToolNames.includes("prepare_experience_import"));
  has(chat, "prepare_experience_import");
  assert.match(chat.request().systemPrompt, /record_experience_material_chunk/u);

  assert.match(chat.toolbox.load(["browser"]).refused[0]!.reason, /先在内置浏览器打开/u);
});

test("the page tools come when a page is open and the message is about it", async () => {
  const chat = chatWithAllTools({ page: "https://jobs.example/apply" });
  await chat.send("你好");
  lacks(chat, "browser_fill_field");
  await chat.send("帮我把这个申请表填好");
  has(chat, "request_write_access", "browser_fill_field", "get_answer_vault", "browser_start_review");
});

test("after a restart the transcript brings back what the chat worked with", async () => {
  const chat = chatWithAllTools();
  chat.called("create_resume_workspace");
  chat.called("load_tools", { groups: ["tracker", "made-up"] });
  await chat.send("好的");
  has(chat, "apply_resume_content", "prepare_application_record");
  lacks(chat, "prepare_agent_task");
});

test("a tool that is not described can still be run", async () => {
  const chat = chatWithAllTools();
  await chat.send("你好");
  lacks(chat, "prepare_application_record");
  assert.ok(chat.state.allowed.some(({ name }) => name === "prepare_application_record"));
  chat.called("prepare_application_record");
  has(chat, "prepare_application_record", "prepare_mail_tracker_update");
});

test("a small model keeps what the message needs and lets go of what it does not", async () => {
  const chat = chatWithAllTools({ window: 32_000 });
  chat.called("create_resume_workspace");
  chat.called("prepare_agent_task");
  await chat.send("https://jobs.example/1 帮我保存这个岗位");
  has(chat, "prepare_jd_import");
  lacks(chat, "apply_resume_content");
  assert.ok(chat.tokens() <= 32_000 * 0.45, `${chat.tokens()} tokens`);

  await chat.send(RESUME);
  has(chat, "apply_resume_content");
  chat.state.window = 128_000;
  has(chat, "apply_resume_content", "prepare_jd_import", "prepare_agent_task");
});

test("a background task gets its rules and exactly the tools it was granted", async () => {
  const chat = chatWithAllTools();
  chat.state.task = { id: "task-1", capabilityProfile: "resume_job_apply" };
  await chat.send("继续");
  assert.match(chat.request().systemPrompt, /运行中的后台任务/u);
  assert.doesNotMatch(chat.request().systemPrompt, /load_tools/u);
  assert.deepEqual(chat.request().tools, chat.state.allowed);
  lacks(chat, "load_tools");
});
