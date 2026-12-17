import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

import { desktopErrorMessage } from "../src/desktop/renderer/src/chat/desktop-error-message.js";
import {
  completedToolProgressLabel,
  startedToolProgressLabel,
} from "../src/desktop/renderer/src/chat/resume-progress-label.js";
import { setLocale, translate } from "../src/desktop/renderer/src/i18n/locale.js";
import { createExperienceImportApprovalDraft } from "../src/import/approval-draft.js";
import { ExperienceImportProposalStore } from "../src/import/proposal-store.js";
import { createJdSaveApprovalDraft } from "../src/jd/approval-draft.js";
import { JdProposalStore } from "../src/jd/proposal-store.js";
import { createResumeSaveApprovalDraft } from "../src/resume/save/approval-draft.js";
import type { ResumeSaveApprovalPayload } from "../src/resume/save/types.js";

const rendererRoot = join(process.cwd(), "src/desktop/renderer/src");
const i18nRoot = join(rendererRoot, "i18n");
const CJK = /[一-鿿]/u;
const CALL = /(?<![\w$.])(?:\$tf|\$t|translateFormat|translate)\(/gu;
const LITERAL = /(['"`])((?:(?!\1)[^\\]|\\.)*?)\1/gu;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(vue|ts)$/u.test(name)) out.push(full);
  }
  return out;
}

/** Text of the first call argument, honoring quotes and nested brackets. */
function firstArgument(text: string, start: number): string {
  let depth = 0;
  let quote = "";
  for (let i = start; i < text.length; i += 1) {
    const char = text[i]!;
    if (quote) {
      if (char === "\\") i += 1;
      else if (char === quote) quote = "";
      continue;
    }
    if (char === "'" || char === '"' || char === "`") quote = char;
    else if ("([{".includes(char)) depth += 1;
    else if (")]}".includes(char)) {
      if (depth === 0) return text.slice(start, i);
      depth -= 1;
    } else if (char === "," && depth === 0) return text.slice(start, i);
  }
  return text.slice(start);
}

function unescape(raw: string): string {
  return raw.replace(/\\(n|t|'|"|`|\\)/gu, (_match, char: string) =>
    char === "n" ? "\n" : char === "t" ? "\t" : char);
}

function literalKeys(): Array<{ key: string; at: string }> {
  const keys: Array<{ key: string; at: string }> = [];
  for (const file of walk(rendererRoot)) {
    const rel = relative(rendererRoot, file).replaceAll("\\", "/");
    if (rel.startsWith("i18n/")) continue;
    const text = readFileSync(file, "utf8");
    for (const call of text.matchAll(CALL)) {
      const argument = firstArgument(text, call.index! + call[0].length);
      const line = text.slice(0, call.index).split("\n").length;
      for (const literal of argument.matchAll(LITERAL)) {
        if (literal[1] === "`" && literal[2]!.includes("${")) continue;
        const key = unescape(literal[2]!);
        if (CJK.test(key)) keys.push({ key, at: `${rel}:${line}` });
      }
    }
  }
  return keys;
}

async function catalogEntries(): Promise<Array<[string, string, string]>> {
  const entries: Array<[string, string, string]> = [];
  for (const name of readdirSync(i18nRoot).filter((file) => /^catalog-.*\.ts$/u.test(file))) {
    const module = await import(pathToFileURL(join(i18nRoot, name)).href) as
      Record<string, Record<string, string>>;
    for (const record of Object.values(module)) {
      for (const [key, value] of Object.entries(record)) entries.push([name, key, value]);
    }
  }
  return entries;
}

function inEnglish<T>(run: () => T): T {
  setLocale("en-US");
  try {
    return run();
  } finally {
    setLocale("zh-CN");
  }
}

test("every literal $t/$tf/translate key in the renderer has an en-US entry", () => {
  const keys = literalKeys();
  assert.ok(keys.length > 500, `scanner found only ${keys.length} keys`);
  const missing = inEnglish(() =>
    keys.filter(({ key }) => translate(key) === key).map(({ key, at }) => `${at} ${JSON.stringify(key)}`));
  assert.deepEqual(missing, [], `${missing.length} keys render as Chinese in English mode`);
});

test("every catalog is registered and keeps interpolation tokens intact", async () => {
  const tokens = (text: string) => [...text.matchAll(/\{(\w+)\}/gu)].map((m) => m[1]).sort().join(",");
  const problems: string[] = [];
  const entries = await catalogEntries();
  inEnglish(() => {
    for (const [file, key, value] of entries) {
      if (CJK.test(value)) problems.push(`${file} ${key}: value contains Chinese`);
      if (tokens(key) !== tokens(value)) problems.push(`${file} ${key}: tokens differ`);
      if (key !== value && translate(key) === key) problems.push(`${file} ${key}: not registered`);
    }
  });
  assert.deepEqual(problems, []);
});

test("resume progress labels are translated without changing the Chinese copy", () => {
  const started = ["search_jds", "search_experiences", "get_experience",
    "begin_experience_material_ingestion", "record_experience_material_chunk",
    "create_resume_workspace", "pause_resume_for_material"];
  const applyArgs = [{ tailRewrites: [] }, { tailGrowths: [] }, { bulletRemovals: [] },
    { lineExpansions: [] }, { lineRewrites: [] }, { bulletAdditions: [] }, { bulletUpdates: [] }, {}];
  const base = { usageRatio: 0.934, remainingTailCount: 3 };
  const completed = [
    { phase: "complete" }, { phase: "complete", usageRatio: undefined },
    { phase: "tail_repair", repairedTailCount: 2 }, { phase: "tail_repair", progressedTailCount: 2 },
    { phase: "tail_repair" }, { phase: "tail_repair", usageRatio: undefined },
    { phase: "tail_repair", measuredTailCount: 4 },
    { phase: "depth_repair", appliedRewriteCount: 5, stackedProgressCount: 1 }, { phase: "depth_repair" },
    { phase: "filling", appliedRewriteCount: 5, stackedProgressCount: 2 },
    { phase: "filling", measuredRewriteCount: 4 }, { phase: "filling", usageRatio: undefined },
    { phase: "trimming", removedBulletCount: 1 }, { phase: "trimming" },
    { phase: "awaiting_material" }, { phase: "awaiting_confirmation" },
    { phase: "drafting", appliedItemCount: 2 }, { phase: "drafting" },
  ].map((item) => ({ ...base, ...item }) as Parameters<typeof completedToolProgressLabel>[0]);
  const labels = () => [
    ...started.map((name) => startedToolProgressLabel(name, {})),
    ...applyArgs.map((args) => startedToolProgressLabel("apply_resume_content", args)),
    ...completed.map((progress) => completedToolProgressLabel(progress)),
  ];
  const english = inEnglish(labels);
  assert.deepEqual(english.filter((label) => !label || CJK.test(label)), []);
  assert.equal(english[started.length + applyArgs.length + 2], "Fixed 2 final lines, page fill 93.4%, 3 remaining");
  assert.equal(labels()[started.length + applyArgs.length + 2], "已修复 2 条尾行，页面占用率 93.4%，剩余 3 条");
});

test("friendly run errors shown in chat have English entries", () => {
  const raw = ["insufficient_credits", "already processing", "candidate_not_exportable",
    "candidate_not_ready_for_save", "stale_candidate_revision", "resume-drafts: broken"];
  const english = inEnglish(() => raw.map((message) => translate(desktopErrorMessage(new Error(message)))));
  assert.deepEqual(english.filter((message) => CJK.test(message)), []);
  assert.equal(inEnglish(() => translate("host said: disk full")), "host said: disk full");
});

/** Start and end of the first argument of every translation call in a file. */
function translatedSpans(text: string): Array<[number, number]> {
  return [...text.matchAll(CALL)].map((call) => {
    const start = call.index! + call[0].length;
    return [start, start + firstArgument(text, start).length];
  });
}

/** Copy that used to render as raw Chinese in English mode. */
const WRAPPED_SPOTS: Record<string, string[]> = {
  "agent-tasks/loop-select-options.ts": ["7 天", "30 天", "90 天", "15 分钟"],
  "components/ToolActivity.vue": ["部分步骤未完成，请查看提示", "正在处理", "正在整理结果"],
  "material/MaterialLibraryList.vue": ["未归类", "等待 OCR", "待确认", "处理失败", "OCR 已过期"],
  "material/MaterialDetailPanel.vue": ["未归类", "等待 OCR", "待确认", "处理失败", "材料详情"],
  "agent-tasks/LoopDelegationReview.vue": ["发件", "收件", "授权范围"],
  "agent-tasks/AgentTaskInspector.vue": ["岗位源未命名", "发件", "收件", "直连邮箱", "分钟", "小时检查", "天复盘"],
  "components/ProfileDialog.vue": ["主要：", "未设置", "未填写", " 年"],
  "components/MailConnectionsSettings.vue": ["连接 ", "尚未配置"],
};

test("formerly raw renderer copy sits in a translation call with a checkable key", () => {
  const problems: string[] = [];
  for (const [rel, phrases] of Object.entries(WRAPPED_SPOTS)) {
    const text = readFileSync(join(rendererRoot, rel), "utf8");
    const spans = translatedSpans(text);
    for (const phrase of phrases) {
      assert.ok(text.includes(phrase), `${rel} no longer contains ${phrase}`);
      for (let at = text.indexOf(phrase); at !== -1; at = text.indexOf(phrase, at + 1)) {
        if (spans.some(([start, end]) => at >= start && at < end)) continue;
        problems.push(`${rel}:${text.slice(0, at).split("\n").length} ${phrase}`);
      }
    }
    for (const [start, end] of spans) {
      for (const literal of text.slice(start, end).matchAll(LITERAL)) {
        const dynamic = literal[1] === "`" && literal[2]!.includes("${");
        if (dynamic && CJK.test(literal[2]!)) problems.push(`${rel}: dynamic key ${literal[0]}`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

const loopOptionsModule = "../src/desktop/renderer/src/agent-tasks/loop-select-options.js";

test("Loop option labels switch to English and keep the Chinese copy", async () => {
  const options = await import(loopOptionsModule) as Record<string, unknown>;
  const labels = () => Object.values(options)
    .filter((value): value is () => Array<{ label: string }> =>
      typeof value === "function" && value.length === 0)
    .flatMap((build) => build().map((option) => option.label));
  const chinese = labels();
  for (const label of ["7 天", "30 天", "90 天", "15 分钟"]) assert.ok(chinese.includes(label), label);
  const english = inEnglish(labels);
  assert.equal(english.length, chinese.length);
  assert.deepEqual(english.filter((label) => CJK.test(label)), []);
});

test("approval card titles and descriptions from the main process have English entries", () => {
  const jd = createJdSaveApprovalDraft(new JdProposalStore().create(
    "原始 JD", "前端工程师", null, null, [], { kind: "pasted", url: null }));
  const experience = createExperienceImportApprovalDraft(new ExperienceImportProposalStore()
    .create("text", [{ category: "project", title: "A", content: "a" }], []));
  const resume = (mode: "new_resume" | "replace_resume") => createResumeSaveApprovalDraft({
    mode, candidateId: "c", title: "t", targetRole: null, resumeId: "r",
    observation: { bullets: [], used_height_px: 1, available_height_px: 1, template_id: "resume-standard", profile_version: "v" },
  } as unknown as ResumeSaveApprovalPayload);
  const copy = [jd.title, jd.description, experience.description,
    resume("new_resume").title, resume("replace_resume").title, resume("replace_resume").description];
  assert.deepEqual(inEnglish(() => copy.filter((text) => CJK.test(translate(text)))), []);
});

test("profile sync banner copy has English entries", () => {
  const banner = readFileSync(join(rendererRoot, "components/ProfileSyncBanner.vue"), "utf8");
  const script = banner.slice(0, banner.indexOf("</script>"));
  const keys = [...script.matchAll(LITERAL)].map((match) => match[2]!).filter((key) => CJK.test(key));
  assert.ok(keys.length >= 6, `found only ${keys.length} banner strings`);
  assert.deepEqual(inEnglish(() => keys.filter((key) => translate(key) === key)), []);
});
