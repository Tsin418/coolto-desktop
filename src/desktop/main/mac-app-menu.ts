import type { MenuItemConstructorOptions } from "electron";

import { hostText, onHostLanguageChanged } from "./host-language.js";

/**
 * Electron's own menu, with the product's name. The default one shows the package name
 * ("About coolto-local-agent"); app.setName would fix that, but it also moves the profile
 * and the keychain entry that opens the local data.
 */
export function macAppMenu(): MenuItemConstructorOptions[] {
  return [
    {
      label: "Coolto",
      submenu: [
        { role: "about", label: hostText("关于 Coolto") },
        { type: "separator" },
        { role: "services" },
        { type: "separator" },
        { role: "hide", label: hostText("隐藏 Coolto") },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit", label: hostText("退出 Coolto") },
      ],
    },
    { role: "fileMenu" },
    { role: "editMenu" },
    { role: "viewMenu" },
    { role: "windowMenu" },
  ];
}

/** Only macOS shows an application menu; the other systems keep Electron's shortcuts. */
export function installMacAppMenu(
  show: (template: MenuItemConstructorOptions[]) => void,
  platform: NodeJS.Platform = process.platform,
): void {
  if (platform !== "darwin") return;
  show(macAppMenu());
  onHostLanguageChanged(() => show(macAppMenu()));
}
