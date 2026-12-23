import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";

import { changelogSection } from "./release-version.mjs";

const NAMES = { win: "Windows", mac: "macOS" };
const missing = (system) => `**${NAMES[system]} 的安装包还没有上传，请先不要发布。** The ${NAMES[system]} files are not here yet. Do not publish.`;
const section = (system, text) => `<!-- files:${system} -->\n### ${NAMES[system]}\n\n${text}\n<!-- /files:${system} -->`;
const sectionOf = (system) => new RegExp(`<!-- files:${system} -->[\\s\\S]*?<!-- /files:${system} -->`, "u");

/** What a person downloads, in the order it is listed; the other files are for the updater. */
const DOWNLOADS = {
  win: [[/-x64\.exe$/u, "Windows 10 / 11"]],
  mac: [[/-arm64\.dmg$/u, "Apple 芯片（M1 及以后） / Apple silicon"], [/-x64\.dmg$/u, "Intel 芯片 / Intel"]],
};

/** Neither system knows the maker of the app, so a first start needs these steps. */
const FIRST_START = {
  win: [
    "安装包没有数字签名。如果出现“Windows 已保护你的电脑”，请点“更多信息”，再点“仍要运行”。装到旧版上即可更新，数据会保留。",
    "The installer is not signed. If you see \"Windows protected your PC\", click \"More info\", then \"Run anyway\". Install it over an older version to update; your data stays.",
  ],
  mac: [
    "应用没有经过 Apple 公证，第一次打开会被拦下。先打开一次，然后在一小时内到 **系统设置 → 隐私与安全性**，点“仍要打开”，再输入登录密码。",
    "更新以后，macOS 会要求输入一次登录密码，才能使用钥匙串里“coolto-local-agent Safe Storage”这一项。它是本机数据的密钥，请选“始终允许”。",
    "The app is not notarized by Apple, so the first start is blocked. Try to open it once, then go to **System Settings → Privacy & Security** within an hour, click \"Open Anyway\" and enter your login password.",
    "After an update macOS asks once for your login password to use \"coolto-local-agent Safe Storage\" in the keychain. That is the key of your local data: choose \"Always Allow\".",
  ],
};

/** The text of a new draft: the changelog of this version, and a place for the files of each system. */
export function newNotes(changelog, version, commit) {
  return [
    changelogSection(changelog, version) ?? "",
    "## 下载 / Downloads",
    ...Object.keys(NAMES).map((system) => section(system, missing(system))),
    `<!-- commit: ${commit} -->`,
  ].join("\n\n");
}

/** Puts the files of one system into the notes and leaves everything a person wrote alone. */
export async function withFiles(notes, system, files) {
  const rows = [];
  for (const [pattern, label] of DOWNLOADS[system]) {
    const path = files.find((file) => pattern.test(file));
    if (!path) throw new Error(`No file like ${pattern} for the release notes`);
    const bytes = await readFile(path);
    const hash = createHash("sha256").update(bytes).digest("hex");
    rows.push(`| ${label} | \`${basename(path)}\` | ${Math.max(1, Math.round(bytes.length / 1024 / 1024))} MB | \`${hash}\` |`);
  }
  const text = section(system, ["| 系统 | 文件 | 大小 | SHA-256 |", "| --- | --- | --- | --- |", ...rows, "", ...FIRST_START[system].map((line) => `- ${line}`)].join("\n"));
  return sectionOf(system).test(notes) ? notes.replace(sectionOf(system), () => text) : `${notes.trimEnd()}\n\n${text}`;
}

/** Systems whose files are still announced as missing. */
export function missingSystems(notes) {
  return Object.keys(NAMES).filter((system) => notes.includes(missing(system))).map((system) => NAMES[system]);
}

/** The commit a draft was built from. GitHub may not keep its own field when the tag exists already. */
export function commitOf(release) {
  return /<!-- commit: ([0-9a-f]+) -->/u.exec(release.body ?? "")?.[1] ?? release.target_commitish;
}
