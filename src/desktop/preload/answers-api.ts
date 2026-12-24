import { ipcRenderer } from "electron";

import type { AnswersDesktopApi } from "../shared/types/answers.js";

export const answersPreloadApi: AnswersDesktopApi = {
  list: () => ipcRenderer.invoke("answers:list"),
  save: (input) => ipcRenderer.invoke("answers:save", input),
  remove: (id) => ipcRenderer.invoke("answers:remove", id),
  draft: (input) => ipcRenderer.invoke("answers:draft", input),
};
