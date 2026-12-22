import type { ChosenResumeSources } from "../../../browser/resume-upload-approval.js";
import type { DeliveryResumeFileStore } from "../../../delivery-resume-files/types.js";
import type { ManagedResumeUploadService } from "./managed-resume-upload-service.js";

/** The two places a user's resume can come from when a web form asks for one. */
export function chosenResumeSources(input: {
  managedResumeUploads: ManagedResumeUploadService;
  deliveryResumeFiles: DeliveryResumeFileStore;
}): ChosenResumeSources {
  const files = input.deliveryResumeFiles;
  return {
    library: input.managedResumeUploads.chosenResumes(),
    original: {
      describe: async (id) => {
        const file = await files.get(id);
        return { title: file.title, filename: file.originalFilename, hash: file.sha256 };
      },
      stage: (id) => files.stage(id),
    },
  };
}
