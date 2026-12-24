import type {
  ExperienceProposalSnapshot,
  ExperienceWriteProposal,
} from "../../../../experience/maintenance-types.js";
import { EXPERIENCE_KIND_LABELS, experienceFieldLabel, experienceKind } from "../../../../experience/experience-kind.js";
import { stripMaterialMarkers } from "../../../../experience/material-content.js";
import { localeCode, translate } from "../i18n/locale.js";

const FIELD_LABELS: Array<
  [keyof ExperienceProposalSnapshot, string]
> = [
  ["category", "类别"],
  ["title", "标题"],
  ["organization", "组织"],
  ["role", "角色"],
  ["location", "地点"],
  ["startDate", "开始时间"],
  ["endDate", "结束时间"],
  ["tags", "标签"],
  ["content", "经历正文"],
  ["status", "状态"],
];

export function experienceProposalTitle(
  proposal: ExperienceWriteProposal,
): string {
  const titles = {
    create: "确认新建经历",
    update: "确认保存修改",
    archive: "确认归档经历",
    restore: "确认恢复经历",
    delete: "确认删除经历",
    accept_server: "确认采用另一版本",
    reapply: "确认重新应用本地修改",
    save_as_new: "确认另存为新经历",
    restore_revision: "确认恢复历史正文",
  };
  return translate(titles[proposal.kind]);
}

export function experienceProposalConfirm(kind: ExperienceWriteProposal["kind"]): string {
  if (kind === "delete") return translate("确认删除");
  if (kind === "archive") return translate("确认归档");
  return translate(kind === "restore" || kind === "restore_revision" ? "确认恢复" : "确认并保存");
}

export function experienceProposalImpact(
  proposal: ExperienceWriteProposal,
): string {
  if (proposal.kind === "archive") {
    return translate("归档后仍可查看和恢复，但恢复前不会参与经历发现、匹配或简历生成。");
  }
  if (proposal.kind === "restore") {
    return translate("恢复后将重新参与经历发现、匹配和简历生成。");
  }
  if (proposal.kind === "delete") {
    return translate("删除后无法恢复，这条经历的版本记录也会一起删除。已生成的简历和投递不受影响。");
  }
  if (proposal.kind === "accept_server" && !proposal.next) {
    return translate("另一版本已经删除这条经历；接受后当前内容也会从我的经历移除。");
  }
  if (proposal.kind === "reapply") {
    return translate("本地修改将基于另一版本重新保存。");
  }
  if (proposal.kind === "save_as_new") {
    return translate("本地内容会保存为一条新的独立经历，原经历按另一版本处理。");
  }
  if (proposal.kind === "restore_revision") {
    return translate("只换回所选版本的正文，其他内容不变。现在的正文会留在版本记录里。");
  }
  return proposal.kind === "create"
    ? translate("确认后保存到这台电脑。")
    : revisionChanged(proposal)
      ? translate("正文有改动，改动前的正文会留在版本记录里。")
      : translate("正文没有变化，只更新下列内容。");
}

export function changedExperienceFields(
  proposal: ExperienceWriteProposal,
): Array<{ label: string; before: string; after: string }> {
  if (!proposal.next) return [];
  return FIELD_LABELS.flatMap(([key, label]) => {
    const before = proposal.current ? display(key, proposal.current) : "—";
    const after = display(key, proposal.next!);
    const shown = key === "organization" || key === "role"
      ? experienceFieldLabel(proposal.next!.category, key) : label;
    return before === after ? [] : [{ label: translate(shown), before, after }];
  });
}

export function revisionChanged(proposal: ExperienceWriteProposal): boolean {
  return Boolean(
    proposal.current
    && proposal.next
    && proposal.current.revisionHash !== proposal.next.revisionHash,
  );
}

function display(
  key: keyof ExperienceProposalSnapshot,
  snapshot: ExperienceProposalSnapshot,
): string {
  const value = snapshot[key];
  if (value === null || value === undefined || value === "") return translate("未填写");
  if (key === "category") return translate(EXPERIENCE_KIND_LABELS[experienceKind(snapshot)]);
  if (key === "content") return stripMaterialMarkers(snapshot.content);
  if (key === "status") return translate(value === "archived" ? "已归档" : "在用");
  if (key === "endDate" && value === "present") return translate("至今");
  if (Array.isArray(value)) {
    return value.length ? value.join(localeCode() === "zh-CN" ? "、" : ", ") : translate("无");
  }
  return String(value);
}
