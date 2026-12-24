import type { ResumeWorkspace } from "../../src/resume/workspace/types.js";

/** A resume without a phone number cannot be handed over, whatever its layout looks like. */
export function withoutPhone<Draft extends Pick<ResumeWorkspace, "structure">>(draft: Draft): Draft {
  const { phone: _phone, ...contact } = draft.structure.contact!;
  return { ...draft, structure: { ...draft.structure, contact } } as Draft;
}
