import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from "@earendil-works/pi-ai/providers/faux";

import { createCooltoAgent } from "../../src/agent/create-agent.js";
import type { ExperienceDetail } from "../../src/api/types.js";
import { createResumeGenerationFollowUp, createResumeOutputRepetitionRecovery, createResumeTurnGovernorRecovery } from
  "../../src/desktop/main/resume-generation-follow-up.js";
import { createResumeInteractionStop } from "../../src/desktop/main/resume-interaction-stop.js";
import type { ResumeCompileResult, ResumeCompileViolation } from "../../src/resume/compiler-types.js";
import { ResumeSourceSnapshotBuilder } from "../../src/resume/source-snapshot.js";
import type { ResumeStructure } from "../../src/resume/types.js";
import { resumeAgentNextAction } from "../../src/resume/workspace/agent-next-action.js";
import type { ResumeWorkspace } from "../../src/resume/workspace/types.js";
import { ResumeWorkspaceStore } from "../../src/resume/workspace/workspace-store.js";
import { createToolRegistry } from "../../src/tools/registry.js";

/**
 * A whole generation with a scripted model: it does exactly what `nextAction` asks for, writes only
 * from the sources, and never gets anything wrong on purpose. The number of model calls is then a
 * property of the host, so two versions of the host can be compared.
 */
export interface ScriptedMaterial {
  education: string;
  /** The first experience is the main one unless one is marked. */
  work: Array<{ title: string; facts: string[]; main?: boolean }>;
  /** How many bullets an experience gets in the first draft; as many as fit when left out. */
  firstBullets?: number;
}

const CHARS_PER_LINE = 46;
const LINES_PER_PAGE = 50;
const LINE_PX = 20;

/** Lays text out by its length, 46 characters a line and 50 lines a page. */
export class LengthCompiler {
  public constructor(private readonly linesPerPage = LINES_PER_PAGE) {}

  public async compile(structure: ResumeStructure): Promise<ResumeCompileResult> {
    let used = 4;
    const bullets: ResumeCompileResult["bullets"] = [];
    for (const section of structure.sections) {
      used += 1.5;
      for (const item of section.items) {
        used += 1.2 + (item.bullets.length ? 0 : Math.ceil([...item.raw_text ?? ""].length / CHARS_PER_LINE));
        for (const bullet of item.bullets) {
          const length = [...bullet.text].length;
          const lineCount = Math.max(1, Math.ceil(length / CHARS_PER_LINE));
          const lastLineRatio = (length - (lineCount - 1) * CHARS_PER_LINE) / CHARS_PER_LINE;
          used += lineCount;
          bullets.push({
            bulletId: bullet.id, lineCount, lastLineRatio, lastLineWidthPx: lastLineRatio * CHARS_PER_LINE * 13,
            availableLineWidthPx: CHARS_PER_LINE * 13, fontSizePx: 13, ceuPx: 13, noWrapTextWidthPx: length * 13,
            noWrapTextCjk: length, tailPolicyVersion: "resume-tail-v2", passed: lastLineRatio >= 2 / 3,
            tailProbe: { styleSignature: "length-13", separatorText: "，", separatorWidthPx: 13, hardCjk: 9, minCjk: 10,
              idealCjk: 12, maxCjk: 16, wrapRisk: "low" },
          });
        }
      }
    }
    const usageRatio = used / this.linesPerPage;
    const violations: ResumeCompileViolation[] = bullets.filter(({ passed }) => !passed).map(({ bulletId }) =>
      ({ code: "bullet_tail_too_short", message: "Bullet tail is too short.", bulletId }));
    if (usageRatio < 0.92) violations.push({ code: "page_underfilled", message: "Page is underfilled." });
    if (usageRatio > 1) violations.push({ code: "page_overflow", message: "Page overflowed." });
    return {
      templateId: "resume-standard", profileVersion: "resume-standard/v1", profileHash: "sha256:length",
      qualified: !violations.length, fontsReady: true, loadedFontFamilies: ["Noto Serif SC", "Liberation Serif"],
      observedAt: "2026-12-24T00:00:00.000Z", viewport: { widthPx: 1280, heightPx: 900, devicePixelRatio: 1 },
      pageCount: usageRatio > 1 ? 2 : 1, overflowPx: Math.max(0, used - this.linesPerPage) * LINE_PX,
      usedHeightPx: used * LINE_PX, availableHeightPx: this.linesPerPage * LINE_PX, bodyLineHeightPx: LINE_PX,
      bodyFontSizePx: 13, usageRatio, effectiveTargetBand: { minimum: 0.92, target: 0.95, maximum: 0.98 },
      bullets, violations,
    };
  }
}

function experience(id: string, category: ExperienceDetail["category"], title: string, content: string): ExperienceDetail {
  const revision = { id: `rev-${id}`, experienceId: id, content, source: "manual", revisionHash: `hash-${id}`,
    factBankStatus: "ready", createdAt: "2026-07-01T00:00:00Z" };
  return {
    id, category, title, organization: `${title}公司`, role: "数据分析", location: "上海", startDate: "2023-09",
    endDate: "2026-06", tags: ["Python"], resumeSectionKey: null, resumeSectionLabel: null, status: "active",
    currentRevisionId: revision.id, currentRevision: revision, entityVersion: 1, deletedAt: null,
    createdAt: "2026-07-01T00:00:00Z", updatedAt: "2026-07-02T00:00:00Z", revisions: [revision],
  } as unknown as ExperienceDetail;
}

function snapshotBuilder(material: ScriptedMaterial): ResumeSourceSnapshotBuilder {
  const items = [experience("edu-1", "education", "上海示例大学", material.education),
    ...material.work.map(({ title, facts }, index) => experience(`work-${index + 1}`, "work", title, `${facts.join("。")}。`))];
  const jd = {
    id: "jd-1", title: "数据分析师", company: "示例公司", targetRole: "数据分析师", sourceKind: "pasted", sourceUrl: null,
    rawText: "负责业务数据分析，熟悉 Python。", jdHash: "jd-hash", requirementMapId: "map-1", requirementsOrigin: "parsed",
    requirements: [{ id: "req-1", text: "熟悉 Python 数据分析", category: "skill", importance: "high", keywords: ["Python"],
      weight: 0.9, v2Importance: "nice_to_have", v2Category: "domain" }],
    sourceThreadId: null, entityVersion: 1, deletedAt: null, createdAt: "2026-07-01T00:00:00Z", updatedAt: "2026-07-02T00:00:00Z",
  } as any;
  const profile = {
    fullName: "林小满", contactEmail: "lin@example.com", email: "lin@example.com", phone: "13800000000", location: "上海",
    linkedinUrl: null, githubUrl: null, personalWebsite: null, currentTitle: null, currentCompany: null, yearsOfExperience: 0,
    careerStage: "early_career", targetRoles: [], targetIndustries: [], targetLocations: [], preferredLanguage: "zh-CN",
    resumeStyle: "standard",
  } as any;
  return new ResumeSourceSnapshotBuilder({
    currentUser: { getCurrentUser: async () => ({ id: "user-1", email: "lin@example.com" }) },
    profile: { getUserProfile: async () => profile },
    jd: { listJds: async () => ({ items: [jd], nextCursor: null }), getJd: async () => structuredClone(jd) },
    experience: {
      searchExperiences: async () => ({ items, nextCursor: null }),
      getExperience: async (id: string) => structuredClone(items.find((item) => item.id === id)!),
    },
  } as any, { now: () => new Date("2026-12-24T00:00:00.000Z") });
}

const clauses = (text: string) => text.replace(/[。；]+$/u, "").split("，");
const lines = (text: string) => Math.ceil([...text].length / CHARS_PER_LINE);
const bulletTexts = (workspace: ResumeWorkspace) => new Map(workspace.structure.sections.flatMap((section) =>
  section.items.flatMap((item) => item.bullets.map((bullet) => [bullet.id, bullet.text] as const))));

/** The first draft leaves the last clause of a long fact out, as a model that writes tightly does. */
const draftText = (quote: string) => {
  const parts = clauses(quote);
  return (parts.length > 2 ? parts.slice(0, -1) : parts).join("，");
};
const unusedClause = (current: string, quotes: readonly string[]) =>
  quotes.flatMap(clauses).find((clause) => !current.includes(clause));

/** Whole facts up to the lines this experience was given; what is there already gets its missing part. */
function itemBullets(target: any): object[] {
  let room = target.targetLines ?? Number.POSITIVE_INFINITY;
  return target.availableWorkUnits.flatMap((unit: any) => {
    const quotes: string[] = unit.evidence.map((entry: any) => entry.text);
    const kept = target.currentBullets.find((bullet: any) => bullet.workUnitIds.includes(unit.workUnitId));
    const missing = kept && unusedClause(kept.text, quotes);
    const text = kept ? [kept.text, ...(missing ? [missing] : [])].join("，") : quotes.map(draftText).join("，");
    if (!kept && lines(text) > room) return [];
    room -= lines(text);
    return [{ ...(kept ? { bulletId: kept.bulletId } : {}), text, plannedLines: lines(quotes.join("，")), origin: "grounded",
      evidenceIds: unit.evidence.map((entry: any) => entry.evidenceId), workUnitIds: [unit.workUnitId],
      requirementIds: ["req-1"] }];
  });
}

function writeAction(workspace: ResumeWorkspace, action: any, firstBullets?: number): [string, Record<string, unknown>] | undefined {
  switch (action.mode) {
    case "group_work_units":
      return ["apply_resume_content", { workUnits: action.itemTargets.map((target: any) => ({ itemId: target.itemId,
        units: target.evidence.map((entry: any, index: number) => ({ label: `工作 ${index + 1}`, kind: "responsibility",
          evidenceIds: [entry.evidenceId] })) })) }];
    case "write_item_lines":
    case "integrate_supplemental_evidence":
      return ["apply_resume_content", { items: action.itemTargets.map((target: any) =>
        ({ itemId: target.itemId, bullets: itemBullets(target)
          .slice(0, target.currentBullets.length ? undefined : firstBullets) })) }];
    case "increase_usage":
      if (action.requiredInput !== "lineExpansions") {
        return ["apply_resume_content", { bulletAdditions: action.groundedAdditionTargets.slice(0, action.maximumAddedBullets)
          .map((target: any) => ({ itemId: target.itemId, text: draftText(target.sourceQuote), origin: "grounded",
            evidenceIds: target.evidenceIds, ...(target.workUnitId ? { workUnitIds: [target.workUnitId] } : {}),
            requirementIds: ["req-1"] })) }];
      }
      return ["apply_resume_content", { lineExpansions: action.lineExpansionTargets.map((target: any, index: number) => ({
        bulletId: target.bulletId, component: "result", placement: "append",
        insertText: unusedClause(target.currentText, target.sourceQuotes) ?? `支持第 ${index + 1} 项日常工作`,
        ...(target.contentMode ? { contentMode: target.contentMode } : {}) })) }];
    case "batch_tail_rewrite":
      return ["apply_resume_content", { tailRewrites: action.tailRewriteTargets.map((target: any) => {
        const more = unusedClause(target.currentText, target.sourceQuotes);
        const neutral = target.suggestedNeutralCandidates?.slice(0, 2) ?? [];
        const texts = neutral.length ? neutral : [more ? `${target.currentText}，${more}` : `${target.currentText}，配合团队完成`];
        return { bulletId: target.bulletId, candidates: texts.map((revisedText: string) => ({ strategy: "expand", revisedText,
          ...(target.contentMode ? { contentMode: target.contentMode } : {}) })) };
      }) }];
    case "reduce_overflow":
      return action.requiredInput === "bulletRemovals"
        ? ["apply_resume_content", { bulletRemovals: [{ bulletId: action.bulletRemovalTargets[0].bulletId }] }] : undefined;
    case "assess_evidence":
      return ["assess_resume_evidence", { round: action.round, decisions: action.evidenceIds.map((evidenceId: string) =>
        ({ evidenceId, status: "selected", reasonCode: "transferable_fact" })) }];
    default: return undefined;
  }
}

export interface ScriptedRun {
  /** Model calls over the whole conversation, and what the model was asked to do in each. */
  calls: number;
  steps: string[];
  /** How often the user was asked for more material before the draft came to rest. */
  questions: number;
  workspace: ResumeWorkspace;
  texts: string[];
  messages: readonly unknown[];
  store: ResumeWorkspaceStore;
  /** Sends another message; resolves with the steps the model was asked to do for it. */
  say(text: string): Promise<string[]>;
}

/** One request for a resume; every question is answered with "nothing more to add". */
export async function runScriptedGeneration(
  material: ScriptedMaterial, compiler: { compile(structure: ResumeStructure): Promise<ResumeCompileResult> } = new LengthCompiler(),
): Promise<ScriptedRun> {
  const store = new ResumeWorkspaceStore();
  const faux = fauxProvider({ tokensPerSecond: 0 });
  const steps: string[] = [];
  let answered = false;
  // Writes that left the text as it was: after two, the facts are used up and it asks once.
  let idleWrites = 0;
  let asked = false;
  let lastText = "";
  let message = { text: "", timestamp: 0 };
  const respond = (context: { messages: readonly unknown[] }) => {
    const workspace = store.latest();
    if (!workspace) {
      steps.push("create");
      return fauxAssistantMessage(fauxToolCall("create_resume_workspace", { jdId: "jd-1", language: "zh-CN",
        experiences: [{ experienceId: "edu-1" }, ...material.work.map(({ main }, index) => ({ experienceId: `work-${index + 1}`,
          tier: (material.work.some((job) => job.main) ? main : index === 0) ? "main" : "secondary" }))] }), { stopReason: "toolUse" });
    }
    const action: any = resumeAgentNextAction(workspace);
    steps.push(action.mode);
    const target = { candidateId: workspace.candidateId, expectedRevision: workspace.revision };
    if (action.mode === "request_more_material" && answered) {
      answered = false;
      return fauxAssistantMessage(fauxToolCall("confirm_no_resume_material", target), { stopReason: "toolUse" });
    }
    if (JSON.stringify(context.messages.at(-1)).includes("必须调用 decline_resume_material")) {
      steps[steps.length - 1] = "give_up";
      return fauxAssistantMessage(fauxToolCall("decline_resume_material", { ...target, resolution: "best_effort_stalled" }),
        { stopReason: "toolUse" });
    }
    const write = writeAction(workspace, action, material.firstBullets);
    const text = [...bulletTexts(workspace).values()].join("\n");
    idleWrites = write && text && text === lastText ? idleWrites + 1 : 0;
    lastText = text;
    if (write && idleWrites >= 2 && !asked) {
      asked = true;
      steps[steps.length - 1] = "ask_for_material";
      return fauxAssistantMessage(fauxToolCall("pause_resume_for_material", { ...target, reason: "现有事实已经写完",
        question: "还有哪些真实经历可以补充？" }), { stopReason: "toolUse" });
    }
    if (write) return fauxAssistantMessage(fauxToolCall(write[0], { ...target, ...write[1] }), { stopReason: "toolUse" });
    return fauxAssistantMessage(fauxText(action.mode === "stop" ? "简历写好了。" : String(action.question ?? "先写到这里。")));
  };
  faux.setResponses(Array.from({ length: 200 }, () => respond));
  const agent = createCooltoAgent({
    tools: createToolRegistry({ agentOrchestrated: { snapshotBuilder: snapshotBuilder(material), compiler, store,
      currentUserMessageTimestamp: () => message.timestamp } as any }),
    shouldStopAfterTurn: createResumeInteractionStop(store, () => message.text, () => message.timestamp),
    automaticFollowUp: createResumeGenerationFollowUp(store, () => message.timestamp, () => message.text),
    outputRepetitionRecovery: createResumeOutputRepetitionRecovery(store),
    turnGovernorRecovery: createResumeTurnGovernorRecovery(store),
  }, { model: faux.getModel(), streamFn: faux.provider.streamSimple.bind(faux.provider) });
  const say = async (text: string) => {
    message = { text, timestamp: Date.now() + 1000 };
    const before = steps.length;
    await agent.prompt(text);
    return steps.slice(before);
  };
  let questions = 0;
  await say("为数据分析师这个岗位生成一份简历");
  while (questions < 4 && store.latest() && resumeAgentNextAction(store.latest()!).mode === "request_more_material") {
    questions += 1;
    answered = true;
    await say("没有更多材料了，就按现有内容继续");
  }
  const workspace = store.latest()!;
  return { calls: faux.state.callCount, steps: [...steps], questions, workspace, texts: [...bulletTexts(workspace).values()],
    messages: agent.getMessages(), store, say };
}
