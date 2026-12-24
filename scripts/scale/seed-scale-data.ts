// Fills an isolated profile with a lot of made-up data through the app's own storage layer.
// Run it with `node scripts/scale/seed.mjs <folder>`; it refuses to run without --user-data-dir.
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { app } from "electron";

import { SelectedFileRegistry } from "../../src/files/selected-file-registry.js";
import { RegistryMaterialFileBoundary } from "../../src/material/material-file-boundary.js";
import { MaterialImportService } from "../../src/material/material-import-service.js";
import { getResumeFixture } from "../../src/resume/fixtures.js";
import { ApplicationSyncStore } from "../../src/desktop/main/application-library/application-sync-store.js";
import { ConversationStore } from "../../src/desktop/main/conversation-store.js";
import { ExperienceSyncStore } from "../../src/desktop/main/experience-library/experience-sync-store.js";
import { JdSyncStore } from "../../src/desktop/main/jd-library/jd-sync-store.js";
import { LocalWorkspace } from "../../src/desktop/main/local-workspace.js";
import { MaterialFileRepository } from "../../src/desktop/main/material/material-file-repository.js";
import { ResumeSyncStore } from "../../src/desktop/main/resume-library/resume-sync-store.js";
import { InterviewSyncStore } from "../../src/desktop/main/tracker/interview-sync-store.js";
import { NoteSyncStore } from "../../src/desktop/main/tracker/note-sync-store.js";
import { ReminderSyncStore } from "../../src/desktop/main/tracker/reminder-sync-store.js";

const SIZE = { applications: 400, jobs: 600, conversations: 150, longConversations: 5, longMessages: 300,
  experiences: 60, resumes: 30, materials: 100 };

const COMPANIES = ["星河数据", "青柠科技", "北辰智能", "云帆网络", "远山教育", "海棠金融", "九章软件", "晨光医疗", "松果出行", "白鹭电商"];
const ROLES = ["前端开发工程师", "后端开发工程师", "数据分析师", "产品经理", "测试开发工程师", "算法工程师", "运营专员", "客户端开发工程师"];
const LINES = [
  "负责核心业务系统的设计与开发，与产品、设计和测试协作按期交付。",
  "熟悉 TypeScript、Node.js 和关系型数据库，了解常见缓存和消息队列。",
  "参与性能优化与稳定性建设，能定位线上问题并给出可验证的改进方案。",
  "具备良好的沟通能力，能把复杂问题讲清楚，并推动跨团队协作。",
  "有大型前端应用、数据看板或低代码平台经验者优先。",
  "本科及以上学历，计算机相关专业，欢迎应届生投递。",
];
const pick = <T>(list: readonly T[], index: number): T => list[index % list.length]!;
const paragraphs = (length: number, seed: number): string => {
  let text = "岗位职责：\n";
  for (let line = 0; text.length < length; line += 1) {
    if (line === 8) text += "任职要求：\n";
    text += `${line + 1}. ${pick(LINES, seed + line)}\n`;
  }
  return text.slice(0, length);
};
const day = (offset: number, hour = 10): string => {
  const date = new Date(); date.setDate(date.getDate() + offset); date.setHours(hour, 0, 0, 0);
  return date.toISOString();
};

async function seed(): Promise<void> {
  const workspace = new LocalWorkspace();
  const user = await workspace.open();
  const store = workspace.requireStore();
  const origin = workspace.apiBaseUrl;
  const changed = () => undefined;
  const time = (label: string, since: number) => console.log(`${label} ${Math.round((Date.now() - since) / 1000)}s`);
  let since = Date.now();

  const jds = new JdSyncStore(store, changed);
  const jobIds: string[] = [];
  for (let i = 0; i < SIZE.jobs; i += 1) {
    const jd = await jds.createJd({
      title: `${pick(COMPANIES, i)} ${pick(ROLES, i * 3)} ${i + 1}`, company: `${pick(COMPANIES, i)}${i % 37}`,
      targetRole: pick(ROLES, i * 3), rawText: paragraphs(2000 + (i * 397) % 4000, i),
      requirements: Array.from({ length: 8 }, (_, n) => ({ text: pick(LINES, i + n), category: "skill",
        importance: n < 3 ? "high" as const : "medium" as const, keywords: ["TypeScript"] })),
    });
    jobIds.push(jd.id);
  }
  time("jobs", since); since = Date.now();

  const experiences = new ExperienceSyncStore(store, changed);
  for (let i = 0; i < SIZE.experiences; i += 1) {
    await experiences.createExperience({ category: "work", title: `项目经历 ${i + 1}`, organization: pick(COMPANIES, i),
      role: pick(ROLES, i), startDate: "2024-03", endDate: "2025-06", tags: ["TypeScript"], content: paragraphs(1500, i) });
  }
  const resumes = new ResumeSyncStore(store, changed, async () => undefined);
  const resumeIds: string[] = [];
  for (let i = 0; i < SIZE.resumes; i += 1) {
    const structured = getResumeFixture("zh-qualified");
    const published = await resumes.publishNew({
      proposalId: `seed-${i}`, mode: "create", candidateId: `seed-candidate-${i}`, candidateRevision: 1,
      title: `${pick(ROLES, i)}简历 ${i + 1}`, targetRole: pick(ROLES, i), jdId: jobIds[i]!,
      sourceFingerprint: "seed", structured, evidenceBindings: [],
      observation: { pageCount: 1, pageUsageRatio: 0.95 } as never,
    }, `seed-resume-${i}`);
    resumeIds.push(published.id);
  }
  time("experiences and resumes", since); since = Date.now();

  const applications = new ApplicationSyncStore(store, changed);
  const interviews = new InterviewSyncStore(store, changed);
  const notes = new NoteSyncStore(store, changed);
  const reminders = new ReminderSyncStore(store, changed);
  const statuses = ["applied", "applied", "applied", "screening", "interviewing", "interviewing", "offer", "rejected"] as const;
  for (let i = 0; i < SIZE.applications; i += 1) {
    const application = await applications.createApplication({
      jdId: jobIds[i]!, resumeId: resumeIds[i % resumeIds.length]!, companyName: `${pick(COMPANIES, i)}${i % 37}`,
      roleName: pick(ROLES, i * 3), deliveryMethod: "form_fill", appliedAt: day(-(i % 90)),
    });
    const status = pick(statuses, i);
    if (status !== "applied") {
      await applications.transitionApplication(application.id, { toStatus: status, occurredAt: day(-(i % 30)) });
    }
    // Far enough from now that no reminder is due while the app is measured.
    if (i % 2 === 0) await interviews.create(application.id, { roundNumber: 1, interviewType: "technical",
      scheduledAt: day(i % 4 === 0 ? 3 + (i % 40) : -3 - (i % 40), 9 + (i % 8)), timezone: "Asia/Shanghai",
      durationMinutes: 45, locationOrLink: "线上会议", status: i % 4 === 0 ? "scheduled" : "completed" });
    if (i % 3 === 0) await notes.create(application.id, { noteType: "general", content: paragraphs(400, i) });
    if (i % 5 === 0) await reminders.create(application.id, { title: "跟进一下进度",
      remindAt: day(3 + (i % 50)), status: "scheduled" });
  }
  time("applications", since); since = Date.now();

  const conversations = new ConversationStore(origin, user.id);
  for (let i = 0; i < SIZE.conversations; i += 1) {
    const conversation = await conversations.create();
    const count = i < SIZE.longConversations ? SIZE.longMessages : 6 + (i % 10);
    const start = Date.now() - (i + 1) * 3_600_000;
    const messages = Array.from({ length: count }, (_, n) => {
      const timestamp = start + n * 1000;
      if (n % 2 === 0) return { role: "user" as const, timestamp,
        content: `${i < SIZE.longConversations ? `长对话${i + 1}` : `对话${i + 1}`} 第 ${n / 2 + 1} 问：帮我看看这个岗位怎么准备。` };
      return { role: "assistant" as const, timestamp, api: "openai-completions", provider: "seed", model: "seed",
        stopReason: "stop" as const,
        usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
        content: [{ type: "text" as const, text: `## 建议\n\n- ${pick(LINES, n)}\n- ${pick(LINES, n + 1)}\n\n**下一步**：${pick(LINES, n + 2)}\n` }] };
    });
    await conversations.saveMessages(conversation.id, messages);
  }
  time("conversations", since); since = Date.now();

  const folder = join(app.getPath("userData"), "seed-files");
  await mkdir(folder, { recursive: true });
  const registry = new SelectedFileRegistry();
  const importer = new MaterialImportService(new RegistryMaterialFileBoundary(registry),
    await MaterialFileRepository.openForOwner(user.id, origin));
  for (let i = 0; i < SIZE.materials; i += 1) {
    const path = join(folder, `材料${i + 1}.md`);
    await writeFile(path, `# 材料 ${i + 1}\n\n${paragraphs(3000, i)}`);
    const [file] = await registry.registerPaths([path]);
    await importer.import({ fileId: file!.id, ownerId: user.id });
  }
  await rm(folder, { recursive: true, force: true });
  time("materials", since);
  workspace.close();
}

if (!app.commandLine.hasSwitch("user-data-dir")) {
  console.error("Refusing to seed the real profile: pass --user-data-dir=<folder>.");
  app.exit(1);
} else {
  void app.whenReady().then(seed).then(() => app.quit(), (error: unknown) => { console.error(error); app.exit(1); });
}
