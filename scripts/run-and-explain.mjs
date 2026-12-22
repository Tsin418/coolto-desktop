import { spawn } from "node:child_process";

// Runs a command and, when it fails on GitHub Actions, repeats the reason as annotations.
// The full log needs a GitHub login; annotations are visible to everyone who opens the run.
const MESSAGE_LENGTH = 3_500;
const MESSAGE_LIMIT = 8;
const KEPT_CHARACTERS = 2_000_000;

/** The part of the output that says what went wrong: the failed tests, the failed check, else the last lines. */
export function failureText(output) {
  // eslint-disable-next-line no-control-regex -- colour codes are noise in an annotation
  const plain = output.replace(/\u001B\[[0-9;]*m/gu, "").replace(/\r\n/gu, "\n");
  const failed = plain.lastIndexOf("failing tests:");
  if (failed >= 0) return plain.slice(failed).trim();
  // scripts/verify-packaged-features.mjs names the check and the reason first, then what the app showed.
  const check = plain.lastIndexOf("\nFAILED: ");
  if (check >= 0) return plain.slice(check).trim();
  return plain.trimEnd().split("\n").slice(-60).join("\n");
}

/** GitHub's own escaping for the text of a workflow command. */
export function annotations(title, text) {
  const lines = [];
  for (let start = 0; start < text.length && lines.length < MESSAGE_LIMIT; start += MESSAGE_LENGTH) {
    const part = text.slice(start, start + MESSAGE_LENGTH)
      .replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
    lines.push(`::error title=${title} (${lines.length + 1})::${part}`);
  }
  return lines;
}

const command = process.argv.slice(2).join(" ");
if (command && process.argv[1]?.endsWith("run-and-explain.mjs")) {
  let output = "";
  const child = spawn(command, { shell: true, stdio: ["inherit", "pipe", "pipe"] });
  for (const [stream, target] of [[child.stdout, process.stdout], [child.stderr, process.stderr]]) {
    stream.setEncoding("utf8");
    stream.on("data", (text) => {
      target.write(text);
      output = (output + text).slice(-KEPT_CHARACTERS);
    });
  }
  child.on("close", (code, signal) => {
    if (code !== 0 && process.env.GITHUB_ACTIONS === "true") {
      const title = command.replace(/[^\w .-]/gu, " ");
      process.stdout.write(`\n${annotations(title, failureText(output)).join("\n")}\n`);
    }
    process.exitCode = code ?? (signal ? 1 : 0);
  });
}
