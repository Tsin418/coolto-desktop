export type UpdateErrorStage = "check" | "install";

/** Why there is nothing to install, when the app can say so plainly. */
export type UpdateProblem =
  /** GitHub could not be reached. */
  | "offline"
  /** GitHub refused to answer, as it does after too many requests from one address. */
  | "refused"
  /** A newer release exists, but without an installer for this system. */
  | "no-installer"
  /** This build cannot update itself: run from source or packaged for local use. */
  | "unsupported"
  /** The download did not match the checksum of the release and was deleted. */
  | "checksum"
  /** The last installation was cut off; the previous version was put back. */
  | "interrupted";

export type AppUpdatePhase =
  | "idle"
  | "checking"
  | "available"
  | "downloading"
  | "downloaded"
  | "installing"
  | "error";

export interface AppUpdateState {
  phase: AppUpdatePhase;
  currentVersion: string;
  /** Target version discovered in the feed, if any. */
  updateVersion: string | null;
  /** Download progress 0–100 while downloading. */
  percent: number | null;
  /** Error message while in error phase. */
  message: string | null;
  /** Whether the error happened while checking or while installing. */
  errorStage: UpdateErrorStage | null;
  /** Set in the error phase when the cause is a known one. */
  problem: UpdateProblem | null;
}

export type UpdateStateEvent =
  | { type: "checking" }
  | { type: "not-available" }
  | { type: "available"; version: string }
  | { type: "download-started" }
  | { type: "download-progress"; percent: number }
  | { type: "downloaded"; version: string }
  | { type: "installing" }
  | {
      type: "error";
      message: string;
      stage: UpdateErrorStage;
      problem?: UpdateProblem;
      /** The release the problem is about, when it is known. */
      version?: string;
    };
