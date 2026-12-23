import { spawnSync } from "node:child_process";

/**
 * What Windows shows of an installed Coolto: its lines in "Installed apps", its shortcuts and the
 * program that opens coolto:// links. Only reads.
 */
const QUESTION = `
$ErrorActionPreference = 'SilentlyContinue'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
$keys = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
  'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
  'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall'
$entries = @(Get-ChildItem $keys | Get-ItemProperty | Where-Object { $_.DisplayName -match '^Coolto( |$)' } | ForEach-Object {
  @{ name = $_.DisplayName; version = $_.DisplayVersion; publisher = "$($_.Publisher)"; uninstall = "$($_.QuietUninstallString)" }
})
$shell = New-Object -ComObject Shell.Application
function Read-Links($place, $folder, [switch]$Deep) {
  if (-not $folder) { return }
  Get-ChildItem -LiteralPath $folder -Filter *.lnk -File -Recurse:$Deep | ForEach-Object {
    $link = $shell.NameSpace($_.DirectoryName).ParseName($_.Name)
    $target = "$($link.GetLink.Path)"
    if ($_.BaseName -like '*Coolto*' -or $target -like '*\\Coolto.exe') { @{ place = $place; name = $_.BaseName; target = $target } }
  }
}
$shortcuts = @(
  Read-Links 'desktop' ([Environment]::GetFolderPath('Desktop'))
  Read-Links 'desktop' ([Environment]::GetFolderPath('CommonDesktopDirectory'))
  Read-Links 'start menu' ([Environment]::GetFolderPath('StartMenu')) -Deep
  Read-Links 'start menu' ([Environment]::GetFolderPath('CommonStartMenu')) -Deep
)
$links = "$((Get-ItemProperty 'HKCU:\\Software\\Classes\\coolto\\shell\\open\\command').'(default)')"
$running = @(Get-CimInstance Win32_Process -Filter "Name = 'Coolto.exe'" | ForEach-Object { @{ pid = $_.ProcessId; path = "$($_.ExecutablePath)"; line = "$($_.CommandLine)" } })
ConvertTo-Json @{ entries = $entries; shortcuts = $shortcuts; links = $links; running = $running } -Depth 4 -Compress
`;

export function windowsState() {
  const asked = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand",
    Buffer.from(QUESTION, "utf16le").toString("base64")], { encoding: "utf8", windowsHide: true, timeout: 60_000 });
  const text = asked.stdout?.trim();
  if (!text) throw new Error(`Could not read the installed apps: ${asked.error?.message ?? asked.stderr}`);
  return JSON.parse(text);
}

/** An installer replaces and removes whatever Coolto it finds, so a check must never meet a real one. */
export function installedProblem({ entries, shortcuts, running }) {
  const found = [...entries.map((entry) => entry.name), ...shortcuts.map((item) => `a shortcut to ${item.target}`),
    ...running.map((item) => `${item.path} is running`)];
  return found.length ? `Coolto is already on this computer (${found.join("; ")}). This check installs and removes Coolto and `
    + "would replace that one, so it did not start. Run it on a computer without Coolto, or let the package check of a pull request do it."
    : undefined;
}

/** What is wrong with an installation in `folder`; empty when it is there exactly once. */
export function installationProblems({ entries, shortcuts, links }, { version, folder }) {
  const problems = [];
  const same = (left, right) => left.toLowerCase() === right.toLowerCase();
  const program = `${folder}\\Coolto.exe`;
  if (entries.length !== 1) problems.push(`${entries.length} lines in "Installed apps" instead of 1: ${entries.map((entry) => entry.name).join(", ") || "none"}`);
  for (const entry of entries) {
    if (entry.version !== version) problems.push(`"Installed apps" shows version ${entry.version} instead of ${version}`);
    if (!entry.publisher) problems.push("\"Installed apps\" shows no publisher");
    if (!entry.uninstall.toLowerCase().startsWith(`"${folder}\\`.toLowerCase())) problems.push(`The uninstaller is not in ${folder}: ${entry.uninstall}`);
  }
  for (const place of ["desktop", "start menu"]) {
    const found = shortcuts.filter((item) => item.place === place);
    if (found.length !== 1) problems.push(`${found.length} shortcuts on the ${place} instead of 1: ${found.map((item) => `${item.name} -> ${item.target}`).join(", ") || "none"}`);
    for (const item of found) if (!same(item.target, program)) problems.push(`The shortcut on the ${place} opens ${item.target} instead of ${program}`);
  }
  if (links && !links.toLowerCase().includes(program.toLowerCase())) problems.push(`coolto:// links open another program: ${links}`);
  return problems;
}

/** What an uninstall left behind; `folders` are the ones that still exist. */
export function leftoverProblems({ entries, shortcuts, links, running }, folders) {
  return [
    ...entries.map((entry) => `"Installed apps" still shows ${entry.name}`),
    ...shortcuts.map((item) => `The shortcut ${item.name} is still on the ${item.place}`),
    ...links ? [`coolto:// links still open ${links}`] : [],
    ...running.map((item) => `Still running: ${item.path}`),
    ...folders.map((folder) => `Still there: ${folder}`),
  ];
}
