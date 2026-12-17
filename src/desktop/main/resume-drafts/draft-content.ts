import { sha256, stableStringify } from "../../../resume/stable-snapshot.js";
import type { ResumeWorkspace } from "../../../resume/workspace/types.js";

/** The revision and body a draft write starts from; metadata changes never move it. */
export interface ResumeDraftHead {
  revision: number;
  contentHash: string;
}

export function draftHead(workspace: ResumeWorkspace): ResumeDraftHead {
  return { revision: workspace.revision, contentHash: workspaceContentHash(workspace) };
}

export function sameDraftHead(left: ResumeDraftHead, right: ResumeDraftHead): boolean {
  return left.revision === right.revision && left.contentHash === right.contentHash;
}

/** Same wording as the other stale-revision refusals; the caller must re-read and retry. */
export function draftChangedError(revision: number): Error {
  return new Error(`简历已变化到修订 ${revision}，已拒绝用旧版本覆盖，请重新打开简历后再修改`);
}

export function workspaceContentChanged(
  base: ResumeWorkspace,
  proposed: ResumeWorkspace,
): boolean {
  return workspaceContentHash(base) !== workspaceContentHash(proposed);
}

export function changedBullets(
  base: ResumeWorkspace,
  proposed: ResumeWorkspace,
): string[] {
  const before = new Map(
    base.structure.sections.flatMap((section) =>
      section.items.flatMap((item) =>
        item.bullets.map((bullet) => [bullet.id, bullet.text] as const),
      ),
    ),
  );
  return proposed.structure.sections
    .flatMap((section) => section.items)
    .flatMap((item) => item.bullets)
    .filter((bullet) => before.get(bullet.id) !== bullet.text)
    .map((bullet) => bullet.id);
}

function workspaceContentHash(workspace: ResumeWorkspace): string {
  // JSON round trip first: an in-memory workspace may carry `undefined` fields that the
  // copy on disk no longer has, and both must hash the same.
  return sha256(stableStringify(JSON.parse(JSON.stringify({
    structure: workspace.structure,
    bindings: workspace.bindings,
    supplementalEvidence: workspace.supplementalEvidence ?? [],
  })) as unknown));
}
