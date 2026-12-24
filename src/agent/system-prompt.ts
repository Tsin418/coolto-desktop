import { FULL_SYSTEM_PROMPT } from "./prompt/sections.js";

export const SYSTEM_PROMPT_VERSION = "coolto-local-agent/v168";

/** All rules. A chat gets only the sections its work needs: see `composeSystemPrompt`. */
export const COOLTO_SYSTEM_PROMPT = FULL_SYSTEM_PROMPT;
