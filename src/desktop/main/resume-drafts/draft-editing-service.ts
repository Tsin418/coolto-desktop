import type {
  ResumeDraftDetail,
  ResumeDraftEditInput,
  ResumeDraftFitInput,
  ResumeDraftLineSpacingInput,
  ResumeDraftRestoreInput,
} from "../../shared/types.js";
import { updateDraftWorkspace, withFirstVersion } from "../../../resume/draft/projection.js";
import { resumeTextSizePercent } from "../../../resume/layout-text-size.js";
import type { ResumeWorkspace } from "../../../resume/workspace/types.js";
import { ResumeManualEditor } from "../../../resume/draft/manual-editor.js";
import { ResumeDraftService } from "./resume-draft-service.js";
import { restoreDraftCheckpoint } from "./draft-restore.js";
import { toResumeDraftDetail } from "./draft-view.js";

export class ResumeDraftEditingService {
  public constructor(
    private readonly drafts: ResumeDraftService,
    private readonly editor: ResumeManualEditor,
  ) {}

  public async get(artifactId: string): Promise<ResumeDraftDetail> {
    return toResumeDraftDetail(await this.drafts.get(artifactId));
  }

  public async edit(input: ResumeDraftEditInput): Promise<ResumeDraftDetail> {
    const current = await this.drafts.get(input.artifactId);
    if (current.pendingChange) {
      throw new Error("请先接受或拒绝当前 AI 修改");
    }
    const workspace = await this.editor.edit(
      current.workspace,
      input.target,
      input.text,
    );
    const updated = updateDraftWorkspace(
      withFirstVersion(current),
      requireConversationId(current.conversationIds),
      workspace,
    );
    await this.drafts.save(updated);
    if (input.createCheckpoint === false) {
      return toResumeDraftDetail(updated);
    }
    return toResumeDraftDetail(
      await this.drafts.checkpoint(
        updated.artifactId,
        "manual_edit",
        "手动修改",
      ),
    );
  }

  public async setLineSpacing(
    input: ResumeDraftLineSpacingInput,
  ): Promise<ResumeDraftDetail> {
    const size = input.textSizePercent;
    return this.changeLayout(input, (workspace) => size === 100 && input.scalePercent === 100
      ? "还原默认" : size !== undefined && size !== resumeTextSizePercent(workspace.structure) ? "调整字号" : "调整行间距",
    (workspace) => this.editor.setLineSpacing(workspace, input.scalePercent, size));
  }

  public async fitToPage(input: ResumeDraftFitInput): Promise<ResumeDraftDetail> {
    return this.changeLayout(input, () => "适应页面", (workspace) => this.editor.fitToPage(workspace));
  }

  /** Every layout change: only for the revision on screen, never over an open AI change, one checkpoint. */
  private async changeLayout(
    input: ResumeDraftFitInput,
    label: (workspace: ResumeWorkspace) => string,
    change: (workspace: ResumeWorkspace) => Promise<ResumeWorkspace>,
  ): Promise<ResumeDraftDetail> {
    const current = await this.drafts.get(input.artifactId);
    if (current.workspace.revision !== input.expectedRevision) {
      throw new Error(
        `简历已变化到修订 ${current.workspace.revision}，请重新调整版面`,
      );
    }
    if (current.pendingChange) {
      throw new Error("请先接受或拒绝当前 AI 修改");
    }
    const workspace = await change(current.workspace);
    if (workspace === current.workspace) return toResumeDraftDetail(current);
    const updated = updateDraftWorkspace(
      withFirstVersion(current),
      requireConversationId(current.conversationIds),
      workspace,
    );
    await this.drafts.save(updated);
    return toResumeDraftDetail(
      await this.drafts.checkpoint(
        updated.artifactId,
        "manual_edit",
        label(current.workspace),
      ),
    );
  }

  /** After an app update the stored measurement may no longer be what the page prints as. */
  public async remeasure(artifactId: string): Promise<boolean> {
    const current = await this.drafts.get(artifactId);
    if (current.pendingChange) return false;
    const workspace = await this.editor.remeasure(current.workspace);
    if (!workspace) return false;
    await this.drafts.save(updateDraftWorkspace(
      current, requireConversationId(current.conversationIds), workspace));
    return true;
  }

  public async restore(
    input: ResumeDraftRestoreInput,
  ): Promise<ResumeDraftDetail> {
    return toResumeDraftDetail(await restoreDraftCheckpoint(this.drafts, {
      artifactId: input.artifactId,
      checkpointId: input.checkpointId,
      missing: () => new Error("本地简历版本不存在"),
    }));
  }

  public async accept(artifactId: string): Promise<ResumeDraftDetail> {
    return toResumeDraftDetail(
      await this.drafts.acceptPendingChange(artifactId),
    );
  }

  public async reject(artifactId: string): Promise<ResumeDraftDetail> {
    return toResumeDraftDetail(
      await this.drafts.rejectPendingChange(artifactId),
    );
  }
}

function requireConversationId(values: string[]): string {
  const conversationId = values[0];
  if (!conversationId) throw new Error("本地简历缺少关联对话");
  return conversationId;
}
