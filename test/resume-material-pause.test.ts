import assert from "node:assert/strict";
import test from "node:test";

import type { JdRecord } from "../src/api/types.js";
import { ResumeWorkspaceStore } from "../src/resume/workspace/workspace-store.js";
import { resumeGenerationReadiness } from "../src/resume/workspace/generation-readiness.js";
import { belowStandardShortfalls } from "../src/resume/workspace/below-standard-delivery.js";
import { usableResumeText } from "../src/desktop/main/resume-usable-feedback.js";
import { resumeRunFeedbackState } from "../src/desktop/main/resume-run-feedback-state.js";
import { withoutPhone } from "./support/unusable-draft.js";
import { resumeAgentNextAction } from
  "../src/resume/workspace/agent-next-action.js";
import { evidenceForModel } from "../src/resume/workspace/agent-workspace-evidence.js";
import { createAddResumeMaterialTool } from "../src/tools/agent-orchestrated/add-material.js";
import { createApplyResumeContentTool } from "../src/tools/agent-orchestrated/apply-content.js";
import { createResumeWorkspaceTool } from "../src/tools/agent-orchestrated/create-workspace.js";
import { createDeclineResumeMaterialTool } from "../src/tools/agent-orchestrated/decline-material.js";
import { createPauseResumeForMaterialTool } from "../src/tools/agent-orchestrated/pause-for-material.js";
import {
  createWorkspaceSnapshotBuilder,
  FixtureResumeCompiler,
} from "./support/resume-workspace-fixture.js";
import {
  completeFixtureWorkUnits,
  withFixtureWorkUnits,
} from "./support/resume-work-unit-fixture.js";

function payload(result: { content: readonly { type: string; text?: string }[] }) {
  return JSON.parse(String(result.content[0]?.text ?? "{}"));
}

class SinglePageUnderfillCompiler extends FixtureResumeCompiler {
  public override async compile(
    structure: Parameters<FixtureResumeCompiler["compile"]>[0],
  ) {
    const result = await super.compile(structure);
    return {
      ...result,
      qualified: false,
      pageCount: 1,
      overflowPx: 0,
      usedHeightPx: 800,
      availableHeightPx: 1000,
      usageRatio: 0.8,
      violations: [{ code: "page_underfilled" as const, message: "underfilled" }],
    };
  }
}

test("a missing must-have skill is said once with a usable draft, it does not hold the draft back", async () => {
  const store = new ResumeWorkspaceStore();
  const compiler = new SinglePageUnderfillCompiler();
  const create = createResumeWorkspaceTool(
    createWorkspaceSnapshotBuilder({
      jdRequirements: [technicalRequirement("req-k8s", "Kubernetes 生产部署", "Kubernetes")],
    }),
    compiler,
    store,
  );

  const created = payload(await create.execute("missing-critical-skill", {
    jdId: "jd-1",
    language: "zh-CN",
    experiences: [
      { experienceId: "edu-1" },
      { experienceId: "work-1", tier: "main" },
    ],
  }));
  created.revision = completeFixtureWorkUnits(store).revision;
  created.nextAction = resumeAgentNextAction(store.latest()!);

  assert.equal(created.status, "writing");
  assert.equal(created.nextAction.mode, "write_item_lines");
  assert.ok(created.readiness.blockers.some(
    (blocker: { code: string }) => blocker.code === "critical_skill_evidence_missing",
  ));

  const evidence = evidenceForModel(store.latest()!.sourceSnapshot)
    .filter((entry) => entry.experienceId === "work-1");
  const drafted = payload(await createApplyResumeContentTool(
    compiler,
    store,
  ).execute("write-before-critical-warning", {
    candidateId: created.candidateId,
    expectedRevision: created.revision,
    items: [{
      itemId: "item-work-1",
      bullets: evidence.map((entry) => withFixtureWorkUnits(store.latest()!, {
        text: entry.text.replace(/。$/u, ""),
        origin: "grounded",
        evidenceIds: [entry.evidenceId],
        requirementIds: [],
      })),
    }],
  }));
  // The page claims nothing it cannot prove: it is handed over, and says what it lacks.
  assert.equal(drafted.nextAction.mode, "stop");
  assert.equal("materialRequest" in drafted, false);
  assert.ok(belowStandardShortfalls(store.latest()!)?.includes("critical_skill_evidence_missing"));
  assert.match(usableResumeText(resumeRunFeedbackState(store.latest()!)!.usable!, true),
    /岗位要求的“Kubernetes 生产部署”，经历里没有写到。做过的话，告诉我/u);
  assert.equal(store.latest()!.structure.sections.flatMap((section) =>
    section.items.flatMap((item) => item.bullets)
  ).length, 3);
});

test("must-have technology evidence passes, and a relevant grounded answer closes the gap", async () => {
  const supportedStore = new ResumeWorkspaceStore();
  const supported = payload(await createResumeWorkspaceTool(
    createWorkspaceSnapshotBuilder({
      jdRequirements: [technicalRequirement("req-python", "Python 数据处理", "Python")],
    }),
    new FixtureResumeCompiler(),
    supportedStore,
  ).execute("supported-critical-skill", {
    jdId: "jd-1",
    language: "zh-CN",
    experiences: [{ experienceId: "work-1", tier: "main" }],
  }));
  assert.equal(supported.status, "writing");
  assert.notEqual(supported.nextAction.mode, "request_more_material");

  const store = new ResumeWorkspaceStore();
  const compiler = new SinglePageUnderfillCompiler();
  const created = payload(await createResumeWorkspaceTool(
    createWorkspaceSnapshotBuilder({
      jdRequirements: [technicalRequirement("req-k8s", "Kubernetes 生产部署", "Kubernetes")],
    }),
    compiler,
    store,
  ).execute("missing-then-supplement", {
    jdId: "jd-1",
    language: "zh-CN",
    experiences: [{ experienceId: "work-1", tier: "main" }],
  }));
  created.revision = completeFixtureWorkUnits(store).revision;
  const initialEvidence = evidenceForModel(store.latest()!.sourceSnapshot)
    .filter((entry) => entry.experienceId === "work-1");
  const warned = payload(await createApplyResumeContentTool(
    compiler,
    store,
  ).execute("draft-before-supplement", {
    candidateId: created.candidateId,
    expectedRevision: created.revision,
    items: [{
      itemId: "item-work-1",
      bullets: initialEvidence.map((entry) => withFixtureWorkUnits(
        store.latest()!, {
        text: entry.text.replace(/。$/u, ""),
        origin: "grounded",
        evidenceIds: [entry.evidenceId],
        requirementIds: [],
      })),
    }],
  }));
  assert.equal(warned.nextAction.mode, "stop");
  const add = createAddResumeMaterialTool(
    store,
    () => 9876,
    () => "负责整理周度产品数据并输出复盘报告；使用 Kubernetes 部署数据服务并完成发布检查",
  );
  const unrelated = payload(await add.execute("add-unrelated-material", {
    candidateId: warned.candidateId,
    expectedRevision: warned.revision,
    experienceId: "work-1",
    facts: ["负责整理周度产品数据并输出复盘报告"],
  }));
  const missing = () => resumeGenerationReadiness(store.latest()!).blockers
    .some(({ code }) => code === "critical_skill_evidence_missing");
  assert.equal(missing(), true);

  const resumed = payload(await add.execute("add-critical-skill", {
    candidateId: created.candidateId,
    expectedRevision: unrelated.revision,
    experienceId: "work-1",
    facts: ["使用 Kubernetes 部署数据服务并完成发布检查"],
  }));

  assert.equal(missing(), false);
  assert.equal(resumed.status, "writing");
  assert.equal("materialRequest" in resumed, false);
  assert.notEqual(resumed.nextAction.mode, "request_more_material");
});

test("financial-modeling and office wording recognizes direct equivalent evidence", async () => {
  const store = new ResumeWorkspaceStore();
  const created = payload(await createResumeWorkspaceTool(
    createWorkspaceSnapshotBuilder({
      jdRequirements: [
        technicalRequirement(
          "req-office", "熟练掌握办公常用工具", "办公常用工具",
        ),
        technicalRequirement(
          "req-modeling", "熟练掌握金融建模工具", "金融建模工具",
        ),
      ],
      workContent:
        "熟练使用 Microsoft Office 制作项目材料，并构建维护 50+ 个财务模型。",
    }),
    new FixtureResumeCompiler(),
    store,
  ).execute("supported-finance-tools", {
    jdId: "jd-1",
    language: "zh-CN",
    experiences: [{ experienceId: "work-1", tier: "main" }],
  }));

  assert.notEqual(created.materialRequest?.kind, "critical_skill");
  assert.equal(created.readiness.blockers.some(
    (blocker: { code: string }) =>
      blocker.code === "critical_skill_evidence_missing",
  ), false);
});

test("missing domain or soft-skill evidence does not masquerade as a critical technology gap", async () => {
  const store = new ResumeWorkspaceStore();
  const requirement = technicalRequirement(
    "req-domain",
    "医疗行业商业化经验",
    "医疗行业",
  );
  requirement.category = "domain";
  requirement.v2Category = "domain";
  const created = payload(await createResumeWorkspaceTool(
    createWorkspaceSnapshotBuilder({ jdRequirements: [requirement] }),
    new FixtureResumeCompiler(),
    store,
  ).execute("domain-is-not-technology", {
    jdId: "jd-1",
    language: "zh-CN",
    experiences: [{ experienceId: "work-1", tier: "main" }],
  }));

  assert.equal(created.status, "writing");
  assert.notEqual(created.nextAction.mode, "request_more_material");
});

test("Agent can pause for one material question and resume from the user answer", async () => {
  const store = new ResumeWorkspaceStore();
  const compiler = new FixtureResumeCompiler();
  const create = createResumeWorkspaceTool(
    createWorkspaceSnapshotBuilder(),
    compiler,
    store,
  );
  const created = payload(await create.execute("create", {
    jdId: "jd-1",
    language: "zh-CN",
    experiences: [
      { experienceId: "edu-1" },
      { experienceId: "work-1", tier: "main" },
    ],
  }));
  removeFixtureSemanticLayer(store);
  const reusable = store.latest()!;
  store.restore({
    ...reusable,
    reuseBase: {
      kind: "local",
      resumeId: "existing-resume",
      sourceJdId: "jd-old",
      contentHash: "hash-old",
      retainedBulletCount: 0,
      droppedBulletCount: 0,
    },
  });
  const pause = createPauseResumeForMaterialTool(store);
  const paused = payload(await pause.execute("pause", {
    candidateId: created.candidateId,
    expectedRevision: created.revision,
    reason: "现有证据没有可继续展开的结果事实",
    question: "你在这段数据产品经历中还取得过哪些可量化成果？",
    targetExperienceId: "work-1",
  }));

  assert.equal(paused.status, "needs_user_decision");
  assert.equal(paused.revision, created.revision + 1);
  assert.equal(paused.nextAction.mode, "request_more_material");
  assert.match(paused.nextAction.question, /可量化成果/u);
  assert.match(paused.nextAction.question, /如果不需要补充/u);
  assert.equal(store.latest()!.compileObservedRevision, paused.revision);

  const apply = createApplyResumeContentTool(compiler, store);
  const blocked = payload(await apply.execute("blocked", {
    candidateId: created.candidateId,
    expectedRevision: paused.revision,
    bulletUpdates: [{ bulletId: "not-used", text: "不应写入" }],
  }));
  assert.equal(blocked.revision, paused.revision);
  assert.match(blocked.writeRejectedReason, /等待用户回应补充邀约/u);

  const add = createAddResumeMaterialTool(
    store,
    () => 1234,
    () => "将周报处理时间缩短了 30%",
  );
  const resumed = payload(await add.execute("add", {
    candidateId: created.candidateId,
    expectedRevision: paused.revision,
    requestId: paused.nextAction.requestId,
    experienceId: "work-1",
    facts: ["将周报处理时间缩短了 30%"],
  }));
  assert.equal(resumed.status, "writing");
  assert.equal(resumed.revision, paused.revision + 1);
  assert.equal("materialRequest" in resumed, false);
  assert.equal(store.latest()!.materialRequest, undefined);
  assert.match(JSON.stringify(resumed.addedEvidence), /缩短了 30%/u);
  assert.equal(resumed.nextAction.mode, "integrate_supplemental_evidence");
  assert.ok(resumeGenerationReadiness(store.latest()!).blockers.some(
    (blocker) => blocker.code === "supplemental_evidence_not_integrated",
  ));

  const originalEvidence = evidenceForModel(store.latest()!.sourceSnapshot)
    .filter((entry) => entry.experienceId === "work-1");
  assert.ok(originalEvidence.length >= 2);
  const supplemented = payload(await apply.execute("supplemented", {
    candidateId: created.candidateId,
    expectedRevision: resumed.revision,
    items: [{
      itemId: "item-work-1",
      bullets: [
        {
          text: "使用 Python 清洗运营数据产品",
          origin: "grounded",
          evidenceIds: [originalEvidence[0]!.evidenceId],
          requirementIds: ["req-1"],
        },
        {
          text: "为 3 个团队建立周度报表",
          origin: "grounded",
          evidenceIds: [originalEvidence[1]!.evidenceId],
          requirementIds: ["req-1"],
        },
        {
          text: "将周报处理时间缩短了 30%",
          origin: "grounded",
          evidenceIds: [resumed.addedEvidence[0].evidenceId],
          requirementIds: ["req-1"],
        },
      ],
    }],
  }));
  assert.equal(supplemented.operation.status, "success");
  assert.equal(
    resumeGenerationReadiness(store.latest()!).blockers.some(
      (blocker) => blocker.code === "supplemental_evidence_not_integrated",
    ),
    false,
  );
  assert.equal(
    resumeGenerationReadiness(store.latest()!).blockers.some(
      (blocker) => blocker.code === "grounded_evidence_missing" &&
        blocker.bulletId === "item-work-1-bullet-3",
    ),
    false,
  );
  assert.notEqual(supplemented.nextAction.mode, "request_more_material", "the answer is written in: no second question");
});

test("a resume asks once: after a partial answer no second question follows", async () => {
  const store = new ResumeWorkspaceStore();
  const compiler = new SinglePageUnderfillCompiler();
  const created = payload(await createResumeWorkspaceTool(
    createWorkspaceSnapshotBuilder(),
    compiler,
    store,
  ).execute("create-partial-material", {
    jdId: "jd-1",
    language: "zh-CN",
    experiences: [
      { experienceId: "tiny-work-1", tier: "main" },
      { experienceId: "work-1", tier: "secondary" },
    ],
  }));
  removeFixtureSemanticLayer(store);
  store.restore(withoutPhone(store.latest()!));
  const evidence = evidenceForModel(store.latest()!.sourceSnapshot);
  const drafted = payload(await createApplyResumeContentTool(
    compiler,
    store,
  ).execute("draft-before-count-request", {
    candidateId: created.candidateId,
    expectedRevision: created.revision,
    items: ["tiny-work-1", "work-1"].map((experienceId) => ({
      itemId: `item-${experienceId}`,
      bullets: evidence.filter((entry) => entry.experienceId === experienceId)
        .map((entry) => ({
          text: entry.text.replace(/。$/u, ""),
          origin: "grounded" as const,
          evidenceIds: [entry.evidenceId],
          requirementIds: [],
        })),
    })),
  }));
  const requested = payload(await createPauseResumeForMaterialTool(store)
    .execute("request-partial-material", {
      candidateId: drafted.candidateId,
      expectedRevision: drafted.revision,
      reason: "核心工作单元还可补充具体方法与结果",
      question: "请补充该经历中尚未写入的具体方法、协作或结果",
      targetExperienceId: "tiny-work-1",
    }));
  assert.equal(requested.nextAction.mode, "request_more_material");
  assert.match(requested.nextAction.question, /具体方法/u);
  await assert.rejects(createAddResumeMaterialTool(store, () => 1_999, () => "这条事实不应写入").execute("stale-request-answer", {
    candidateId: requested.candidateId, expectedRevision: requested.revision, requestId: "older-request",
    experienceId: "tiny-work-1", facts: ["这条事实不应写入"],
  }), /requestId 与当前材料请求不一致/u);
  const refusing = new ResumeWorkspaceStore();
  refusing.restore(store.latest()!);
  const declined = payload(await createDeclineResumeMaterialTool(refusing, () => 2_001).execute("no-more-facts", {
    candidateId: requested.candidateId, expectedRevision: requested.revision, requestId: requested.nextAction.requestId,
  }));
  assert.equal(declined.nextAction.mode, "stop_insufficient_material");
  const reopened = payload(await createAddResumeMaterialTool(refusing, () => 2_002, () => "维护周度指标报表并向业务负责人同步数据偏差")
    .execute("answer-after-all", { candidateId: declined.candidateId, expectedRevision: declined.revision,
      requestId: declined.nextAction.requestId, experienceId: "tiny-work-1", facts: ["维护周度指标报表并向业务负责人同步数据偏差"] }));
  assert.equal(reopened.status, "writing", "a fact that comes after a no is still taken");
  assert.equal("materialRequest" in reopened, false);

  const add = createAddResumeMaterialTool(
    store,
    () => 2_000,
    () => "与产品团队核对每周异常数据并记录处理结论；维护周度指标报表并向业务负责人同步数据偏差",
  );
  const partial = payload(await add.execute("partial-answer", {
    candidateId: requested.candidateId,
    expectedRevision: requested.revision,
    requestId: requested.nextAction.requestId,
    experienceId: "tiny-work-1",
    facts: ["与产品团队核对每周异常数据并记录处理结论"],
  }));
  assert.equal(partial.status, "writing");
  assert.equal(partial.nextAction.mode, "integrate_supplemental_evidence");
  const tinySource = evidence.find((entry) =>
    entry.experienceId === "tiny-work-1"
  )!;
  const integrated = payload(await createApplyResumeContentTool(
    compiler,
    store,
  ).execute("integrate-partial-answer", {
    candidateId: partial.candidateId,
    expectedRevision: partial.revision,
    items: [{
      itemId: "item-tiny-work-1",
      bullets: [
        {
          text: tinySource.text.replace(/。$/u, ""),
          origin: "grounded",
          evidenceIds: [tinySource.evidenceId],
          requirementIds: [],
        },
        {
          text: partial.addedEvidence[0].text,
          origin: "grounded",
          evidenceIds: [partial.addedEvidence[0].evidenceId],
          requirementIds: [],
        },
      ],
    }],
  }));
  assert.notEqual(integrated.nextAction.mode, "request_more_material");
  assert.equal("materialRequest" in integrated, false);
  await assert.rejects(createPauseResumeForMaterialTool(store).execute("ask-again", {
    candidateId: integrated.candidateId,
    expectedRevision: integrated.revision,
    reason: "还想要更多",
    question: "还有没有其他补充？",
  }), /已经向用户问过一次素材/u);

  // What the user adds later on their own is still taken.
  const later = payload(await add.execute("later-answer", {
    candidateId: integrated.candidateId,
    expectedRevision: integrated.revision,
    experienceId: "tiny-work-1",
    facts: ["维护周度指标报表并向业务负责人同步数据偏差"],
  }));
  assert.equal(later.status, "writing");
  assert.equal(later.addedEvidence.length, 1);
});

test("pause ignores a search-result short id that is not a workspace experience id", async () => {
  const store = new ResumeWorkspaceStore();
  const created = payload(await createResumeWorkspaceTool(
    createWorkspaceSnapshotBuilder(),
    new FixtureResumeCompiler(),
    store,
  ).execute("create-before-short-reference", {
    jdId: "jd-1",
    language: "zh-CN",
    experiences: [{ experienceId: "work-1", tier: "main" }],
  }));
  removeFixtureSemanticLayer(store);
  const reusable = store.latest()!;
  store.restore({
    ...reusable,
    reuseBase: {
      kind: "local",
      resumeId: "existing-resume",
      sourceJdId: "jd-old",
      contentHash: "hash-old",
      retainedBulletCount: 0,
      droppedBulletCount: 0,
    },
  });
  const paused = payload(await createPauseResumeForMaterialTool(store).execute(
    "pause-with-short-reference",
    {
      candidateId: created.candidateId,
      expectedRevision: created.revision,
      reason: "现有事实不足以继续扩写",
      question: "请补充一项具体方法或结果",
      targetExperienceId: "exp_1",
    },
  ));

  assert.equal(paused.status, "needs_user_decision");
  assert.equal(paused.nextAction.mode, "request_more_material");
  assert.equal("targetExperienceId" in paused.materialRequest, false);
});

test("first-generation resume cannot ask for material while grounded evidence remains", async () => {
  const store = new ResumeWorkspaceStore();
  const created = payload(await createResumeWorkspaceTool(
    createWorkspaceSnapshotBuilder(),
    new FixtureResumeCompiler(),
    store,
  ).execute("create-first-generation", {
    jdId: "jd-1",
    language: "zh-CN",
    experiences: [{ experienceId: "work-1", tier: "secondary" }],
  }));

  await assert.rejects(
    createPauseResumeForMaterialTool(store).execute("pause-too-early", {
      candidateId: created.candidateId,
      expectedRevision: created.revision,
      reason: "我想先问用户",
      question: "是否还有其他内容？",
    }),
    /首次生成仍有可写的真实证据/u,
  );
  assert.equal(store.latest()?.status, "writing");
  assert.equal(store.latest()?.materialRequest, undefined);
});

function technicalRequirement(
  id: string,
  text: string,
  keyword: string,
): JdRecord["requirements"][number] {
  return {
    id,
    text,
    category: "technical",
    importance: "high",
    keywords: [keyword],
    weight: 1,
    v2Importance: "must_have",
    v2Category: "technology",
  };
}

function removeFixtureSemanticLayer(store: ResumeWorkspaceStore): void {
  const { workUnitMap: _removed, ...legacy } = store.latest()!;
  void _removed;
  store.restore(legacy);
}
