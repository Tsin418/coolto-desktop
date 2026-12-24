import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import vue from "@vitejs/plugin-vue";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";

const nativeCorePath = resolve(
  "native/coolto-core/artifacts",
  process.platform === "win32"
    ? "coolto-core.win32-x64-msvc.node"
    : "coolto-core.darwin-universal.node",
);
const nativeCoreSha256 = existsSync(nativeCorePath)
  ? createHash("sha256").update(readFileSync(nativeCorePath)).digest("hex")
  : "";

function materialOcrWorkerBundlePlugin() {
  return {
    name: "material-ocr-worker-bundle",
    closeBundle: {
      order: "post" as const,
      handler(): void {
        const result = spawnSync(process.execPath, ["scripts/build-material-ocr-worker.mjs"], {
          cwd: resolve("."),
          stdio: "inherit",
        });
        if (result.status !== 0) throw new Error("material OCR worker bundle failed");
      },
    },
  };
}

export default defineConfig({
  main: {
    plugins: [
      externalizeDepsPlugin({
        exclude: ["@earendil-works/pi-ai", "@earendil-works/pi-agent-core"],
      }),
      materialOcrWorkerBundlePlugin(),
    ],
    define: {
      __COOLTO_NATIVE_CORE_SHA256__: JSON.stringify(nativeCoreSha256),
    },
    build: {
      minify: "esbuild",
      sourcemap: false,
      lib: {
        entry: resolve("src/desktop/main/index.ts"),
      },
      rollupOptions: {
        output: {
          format: "cjs",
          entryFileNames: "[name].cjs",
          inlineDynamicImports: true,
        },
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      minify: "esbuild",
      sourcemap: false,
      lib: {
        entry: {
          index: resolve("src/desktop/preload/index.ts"),
          "material-feature": resolve("src/desktop/preload/material-feature-index.ts"),
          resume: resolve("src/desktop/resume-preload/index.ts"),
          "fill-pad": resolve("src/desktop/fill-pad-preload/index.ts"),
          "browser-shell": resolve(
            "src/desktop/browser-shell-preload/index.ts",
          ),
          "browser-agent-inspector": resolve(
            "src/desktop/browser-agent-inspector-preload/index.ts",
          ),
          "browser-download-popover": resolve(
            "src/desktop/browser-download-popover-preload/index.ts",
          ),
        },
      },
      rollupOptions: {
        output: {
          format: "cjs",
          entryFileNames: "[name].cjs",
        },
      },
    },
  },
  renderer: {
    root: resolve("src/desktop/renderer"),
    // "localhost" can mean only ::1, which some machines block: the window then stays empty.
    server: { host: "127.0.0.1" },
    plugins: [vue()],
    build: {
      minify: "esbuild",
      sourcemap: false,
      rollupOptions: {
        input: {
          index: resolve("src/desktop/renderer/index.html"),
          "material-feature": resolve("src/desktop/renderer/material-feature.html"),
          resume: resolve("src/desktop/renderer/resume.html"),
          "fill-pad": resolve("src/desktop/renderer/fill-pad.html"),
          "browser-shell": resolve(
            "src/desktop/renderer/browser-shell.html",
          ),
          "browser-agent-inspector": resolve(
            "src/desktop/renderer/browser-agent-inspector.html",
          ),
          "browser-download-popover": resolve(
            "src/desktop/renderer/browser-download-popover.html",
          ),
          ...(process.env.COOLTO_AGENT_TASKS_UI_QA === "1"
            ? {
                "agent-tasks-qa": resolve(
                  "src/desktop/renderer/agent-tasks-qa.html",
                ),
              }
            : {}),
          ...(process.env.COOLTO_PROFILE_PREF_UI_QA === "1"
            ? {
                "profile-pref-qa": resolve(
                  "src/desktop/renderer/profile-pref-qa.html",
                ),
              }
            : {}),
        },
      },
    },
    resolve: {
      alias: {
        "@": resolve("src/desktop/renderer"),
        "@desktop": resolve("src/desktop/shared"),
      },
    },
  },
});
