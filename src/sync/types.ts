export type SyncEntityType =
  | "user_profile"
  | "experience"
  | "job_description"
  | "resume"
  | "application"
  | "application_status_event"
  | "interview_round"
  | "application_note"
  | "reminder"
  | "user_preference";

export type SyncAction = "create" | "update" | "delete" | "transition";
