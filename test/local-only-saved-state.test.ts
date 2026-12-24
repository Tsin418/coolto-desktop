import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  applicationRecord, loadComponent, mountSfc, registerSfc, settle, stub,
} from "./support/tracker-sfc.js";

// This build keeps every record on this computer and has no sync, so a record stays
// "pending" for good. The interface told the user it was waiting for something.
const experience = (syncStatus: string) => ({
  id: "exp-1", title: "增长分析", category: "work", status: "active", tags: [], organization: null,
  role: null, location: null, startDate: null, endDate: null, syncStatus, currentRevisionId: "rev-1",
  createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
  currentRevision: { id: "rev-1", experienceId: "exp-1", content: "正文", source: "manual", createdAt: "2026-12-01T00:00:00.000Z" },
});
const failing = (channel: string, message: string) => async () => {
  throw new Error(`Error invoking remote method '${channel}': Error: ${message}`);
};
Object.assign(globalThis as any, {
  window: Object.assign(new EventTarget(), {
    coolto: {
      data: { onChanged: () => () => undefined },
      experiences: {
        search: async () => ({ items: [experience("pending"), { ...experience("pending"), id: "exp-2" }] }),
        get: async () => experience("pending"),
        history: async () => ({ items: [experience("pending").currentRevision], nextCursor: null }),
      },
      window: { onQuitBlocked: () => () => undefined },
    },
  }),
});

registerSfc([
  "ConnectAnswer",
  "ExperienceDetail", "ExperienceTimelineItem", "ExperienceHistory", "ExperienceRevisionItem", "ExperienceLibraryView",
  "ApplicationRecordPanel", "ApplicationCard", "ProfileSyncBanner", "JdArtifactCard",
  "ApprovalCard", "ApprovalItems", "MailConnectionsSettings", "MailProviderRow", "CalendarSettings", "AiProviderSettings",
]);
const show = async (name: string, props: Record<string, unknown>) =>
  mountSfc(await loadComponent(name), props).root;
const labelsModule = "../src/desktop/renderer/src/tracker/application-labels.js";
const { syncLabel } = await import(labelsModule) as { syncLabel(status: string): string };
const resumeLabelsModule = "../src/desktop/renderer/src/job-assets/job-repository-labels.js";
const { resumeSyncLabel } = await import(resumeLabelsModule) as { resumeSyncLabel(status: string): string };

test("a saved experience carries no label, a problem still does", async () => {
  const notice = async (status: string) =>
    (await show("ExperienceDetail", { experience: experience(status) })).byClass("experience-sync-notice")[0]?.text ?? "";
  for (const status of ["pending", "clean"]) assert.equal(await notice(status), "");
  assert.match(await notice("conflict"), /版本冲突.*两个.*版本/su);
  assert.match(await notice("failed"), /写入失败.*未能保存/su);
  for (const status of ["conflict", "failed"]) assert.doesNotMatch(await notice(status), /已保存/u);

  const badge = async (status: string) => (await show("ExperienceTimelineItem", {
    experience: experience(status), selected: false, highlighted: false, query: "",
  })).byClass("experience-sync-label")[0]?.text.trim() ?? "";
  for (const status of ["pending", "clean"]) assert.equal(await badge(status), "");
  assert.equal(await badge("conflict"), "版本冲突");
  assert.equal(await badge("failed"), "写入失败");
});

test("the only version of an experience is its current one, not one waiting to sync", async () => {
  const root = await show("ExperienceHistory", { experience: experience("pending") });
  root.byTag("button")[0]!.props.onClick();
  await settle();
  assert.match(root.text, /当前版本/u);
  assert.doesNotMatch(root.text, /等待|同步/u);
});

test("a library of saved experiences does not offer to sync them", async () => {
  await show("ExperienceLibraryView", { importFocus: undefined });
  await settle();
  assert.equal(stub("ExperienceTimeline").groups.length, 1);
  assert.equal(Boolean(stub("ExperienceLibraryHeader").hasPending), false);
});

test("applications and jobs read as saved, and a problem never does", async () => {
  assert.equal(syncLabel("pending"), "已保存");
  assert.equal(syncLabel("clean"), "已保存");
  assert.equal(syncLabel("conflict"), "版本冲突");
  assert.equal(syncLabel("failed"), "写入失败");
  const jd = await show("JdArtifactCard", {
    artifact: { proposalId: "p", title: "前端工程师", company: null, status: "saved", sourceKind: "pasted" },
  });
  assert.match(jd.text, /已保存/u);
  assert.doesNotMatch(jd.text, /等待|同步/u);
});

test("the status history does not end with a step that waits for something", async () => {
  const event = { id: "e1", applicationId: "a", fromStatus: "applied", toStatus: "interviewing",
    reason: null, occurredAt: "2026-12-02T02:00:00.000Z", createdAt: "2026-12-02T02:00:00.000Z" };
  const panel = (events: unknown[], over = {}) => show("ApplicationRecordPanel", {
    application: applicationRecord("a", over), events, notes: [], interviews: [],
  });
  assert.equal((await panel([event])).byClass("pending").length, 0);
  // A record older than the history still shows where it stands now.
  assert.match((await panel([])).byClass("pending")[0]!.text, /^当前状态 · 面试/u);
  assert.equal((await panel([], { syncStatus: "clean" })).byClass("tracker-history-warning").length, 1);
});

test("personal details saved on this computer show no spinner and no queue", async () => {
  const banner = await show("ProfileSyncBanner", { status: "pending" });
  assert.match(banner.text, /已保存/u);
  assert.doesNotMatch(banner.text, /同步|队列/u);
  assert.equal(banner.find((node) => /loader/u.test(String(node.props.class))).length, 0);
  assert.match((await show("ProfileSyncBanner", { status: "conflict" })).text, /版本冲突/u);
  assert.doesNotMatch((await show("ProfileSyncBanner", { status: "failed" })).text, /已保存/u);
});

test("a resume in the library has a label only when it differs from what is saved", () => {
  for (const status of ["synced", "cloud_only"]) assert.equal(resumeSyncLabel(status), "");
  for (const status of ["local_only", "local_changes", "cloud_changes", "conflict"]) {
    assert.ok(resumeSyncLabel(status));
  }
});

test("saved records are not coloured like a problem", () => {
  for (const name of ["tracker-cards", "job-repository-list", "experience-library-content", "profile-sync-banner"]) {
    const css = readFileSync(`src/desktop/renderer/src/styles/${name}.css`, "utf8");
    assert.doesNotMatch(css, /(?:sync-state|sync-label|sync-banner)\.pending/u, name);
  }
});

test("a locked mail connection file leaves the Connect buttons in place", async () => {
  const root = await show("MailConnectionsSettings", {
    conversationId: "c",
    api: { mailConnections: {
      providers: async () => [{ provider: "gmail", configured: true }, { provider: "outlook", configured: true }],
      list: failing("mail-connections:list", "无法读取已保存的邮箱连接，请在设置中重新连接邮箱"),
    } },
  });
  await settle();
  const buttons = root.byTag("button").map((button) => button.text.trim());
  assert.ok(buttons.includes("连接 Gmail") && buttons.includes("连接 Outlook"), buttons.join());
  assert.equal(root.byClass("form-error")[0]!.text, "无法读取已保存的邮箱连接，请在设置中重新连接邮箱");
});

test("settings show the reason, not Electron's IPC wrapper", async () => {
  const calendar = await show("CalendarSettings", {
    api: { platform: "darwin", calendar: { status: failing("calendar:status", "面试时区无效") } },
  });
  const provider = await show("AiProviderSettings", {
    api: { aiProvider: {
      // With an address: a request without one never reaches the host (see ai-provider-settings-form).
      get: async () => ({ baseUrl: "https://api.example/v1", modelId: "", hasApiKey: true }),
      models: failing("ai-provider:models", "请重新输入 API Key"),
    } },
  });
  await settle();
  assert.equal(calendar.byClass("form-error")[0]!.text, "面试时区无效");
  await provider.byTag("form")[0]!.props.onSubmit({ preventDefault: () => undefined });
  await settle();
  assert.equal(provider.byClass("is-failed")[0]!.text, "请重新输入 API Key");
});

test("an approval card shows plain words for internal codes and leaves user data alone", async () => {
  const card = await show("ApprovalCard", { request: {
    id: "a", title: "保存岗位描述", description: "", risk: "write", status: "pending", actionType: "jd.save",
    preview: {
      summary: [{ label: "公司", value: "present" }],
      items: [{ title: "熟悉 TypeScript", fields: [
        { label: "要求程度", value: "must_have" }, { label: "结束", value: "present" },
        { label: "类型", value: "phone → video" }, { label: "开始", value: "2024-03" },
      ] }],
    },
  } });
  const item = card.byClass("approval-item-fields")[0]!.text;
  assert.match(item, /要求程度\s*必须.*结束\s*至今.*类型\s*电话面试 → 视频面试.*开始\s*2024-03/su);
  assert.equal(card.byClass("approval-summary")[0]!.byTag("dd")[0]!.text, "present");
});
