export type ResumeMaterialNextAction =
  | {
    mode: "request_more_material";
    requestId?: string;
    question?: string;
    targetExperienceId?: string;
  }
  | {
    mode: "stop_insufficient_material";
    requestId: string;
    reason: string;
  };
