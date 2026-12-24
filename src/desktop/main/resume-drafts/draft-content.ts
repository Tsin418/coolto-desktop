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
/** The assistant worked on a version the user has changed since; its write is refused. */
export function draftChangedError(): Error {
  return new Error("你刚才改过这份简历，助手这次的修改没有写进去，你的改动都在。想让助手接着改，再发一次就行。");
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
