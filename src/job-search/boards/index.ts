import { ashbyBoard } from "./ashby.js";
import type { BoardProvider } from "./board-address.js";
import { greenhouseBoard, leverBoard } from "./greenhouse-lever.js";
import { mokaBoard } from "./moka.js";
import { personioBoard } from "./personio.js";
import { recruiteeBoard, teamtailorBoard, workableBoard } from "./small-boards.js";
import { smartRecruitersBoard } from "./smartrecruiters.js";
import type { JobBoard } from "./types.js";
import { workdayBoard } from "./workday.js";

export const JOB_BOARDS: Readonly<Record<BoardProvider, JobBoard>> = {
  greenhouse: greenhouseBoard, lever: leverBoard, ashby: ashbyBoard, smartrecruiters: smartRecruitersBoard,
  workday: workdayBoard, workable: workableBoard, recruitee: recruiteeBoard, personio: personioBoard,
  teamtailor: teamtailorBoard, moka: mokaBoard,
};

export type { BoardPage, BoardQuery, JobBoard } from "./types.js";
