import assert from "node:assert/strict";
import test from "node:test";

import type { DesktopApi } from "../src/desktop/shared/types.js";
import { submitPrivacyExport } from "../src/desktop/renderer/src/privacy/privacy-export-form.js";
import { useProfileForm } from "../src/desktop/renderer/src/profile/use-profile-form.js";

// Electron wraps what an IPC handler throws as "Error invoking remote method '…': Error: …".
// The dialogs showed that wrapper, and because the text is looked up in the catalog as a
// whole, the English UI never found the translation.
function rejecting(channel: string, message: string): () => Promise<never> {
  return async () => {
    throw new Error(`Error invoking remote method '${channel}': Error: ${message}`);
  };
}

test("the profile dialog shows the reason, not Electron's IPC wrapper", async () => {
  const dialog = useProfileForm({
    profile: { get: rejecting("profile:get", "个人资料不存在") },
  } as unknown as DesktopApi);
  await dialog.load();
  assert.equal(dialog.error.value, "个人资料不存在");
});

test("the export dialog shows the reason, not Electron's IPC wrapper", async () => {
  await assert.rejects(submitPrivacyExport({
    values: { passphrase: "export passphrase", confirmation: "export passphrase" },
    options: { includeConversations: true, includeDrafts: true, includeTasks: true, includeFiles: true },
    reset: () => undefined,
    exportData: rejecting("privacy:export", "导出文件写入失败，请重试"),
  }), { message: "导出文件写入失败，请重试" });
});
