# Third-party notices

Coolto's own code is under the [MIT licence](LICENSE). That licence does not cover the third-party files and packages listed here, which keep their own terms.

中文说明：本文件列出仓库自带的第三方素材和运行时依赖。MIT 许可证只适用于 Coolto 自己的代码。标有 TODO 或「not confirmed」的条目尚未处理完，再分发前请先核对。

How this list was made: dependency licences were read from `package-lock.json` and compared with the `package.json` of each installed package on 2026-12-22, with no mismatches. Asset facts come from the files themselves. This is an inventory, not legal advice.

## Open items

- **Fonts in the Git history:** older commits contain `simsun.ttc` (SimSun) and `times.ttf` (Times New Roman). Both are proprietary and are not covered by the MIT licence. The current version does not contain or use them.
- **Tesseract language data:** the exact upstream origin is not confirmed; see the next section.
- **Rust crates** in the native module: licences not confirmed; see below.
- **Resume template references:** the files under `resources/resume-template/web-reference/`, and `resume-layout-templates-v1.json` next to the fonts, were copied from the sibling projects `cv-agent-app` and `cv-agent-be`. This repository does not record the licence of those projects.
- **App icon:** `build/icon.png` has no recorded source.

## Assets in this repository

| Files | What they are | Licence | Status |
| --- | --- | --- | --- |
| `build/material-ocr/eng.traineddata`, `chi_sim.traineddata` | Tesseract OCR data for English and Simplified Chinese | Apache-2.0 according to the upstream Tesseract `tessdata` project | Not confirmed locally. The files contain no licence text, and the repository does not record the download address or upstream version |
| `src/desktop/renderer/src/resume/template/fonts/NotoSerifSC-Regular.ttf` | Noto Serif SC 2.02, the Chinese resume font. Modified: static Regular weight, one glyph per character, layout tables removed (see `scripts/build-resume-fonts.py`) | SIL OFL 1.1 | Confirmed: [`third_party/noto-serif-sc/OFL.txt`](third_party/noto-serif-sc/OFL.txt) |
| `src/desktop/renderer/src/resume/template/fonts/NotoSerifSC-Bold.ttf` | Noto Serif SC 2.02, the Chinese resume font for bold text. Modified: static Bold weight, one glyph per character, layout tables removed (see `scripts/build-resume-fonts.py`) | SIL OFL 1.1 | Confirmed: [`third_party/noto-serif-sc/OFL.txt`](third_party/noto-serif-sc/OFL.txt) |
| `src/desktop/renderer/src/resume/template/fonts/LiberationSerif-Regular.ttf` | Liberation Serif 2.1.5, the Latin resume font, unmodified | SIL OFL 1.1 | Confirmed: [`third_party/liberation-serif/OFL.txt`](third_party/liberation-serif/OFL.txt) |
| `src/desktop/renderer/src/resume/template/fonts/LiberationSerif-Bold.ttf` | Liberation Serif 2.1.5, the Latin resume font for bold text, unmodified | SIL OFL 1.1 | Confirmed: [`third_party/liberation-serif/OFL.txt`](third_party/liberation-serif/OFL.txt) |
| `third_party/inter/OFL.txt` | Licence of the Inter font, which is installed from `@fontsource/inter` | SIL OFL 1.1 | Confirmed: [`third_party/inter/OFL.txt`](third_party/inter/OFL.txt) |

SHA-256 of the OCR files, for comparison with an upstream copy:

```text
daa0c97d651c19fba3b25e81317cd697e9908c8208090c94c3905381c23fc047  eng.traineddata
fc05d89ab31d8b4e226910f16a8bcbf78e43bae3e2580bb5feefd052efdab363  chi_sim.traineddata
```

## Included in packaged builds

- **Electron** 43.10.1: MIT. It contains Chromium, Node.js and other components. Their notices are in `LICENSE` and `LICENSES.chromium.html` in Electron's distribution (`node_modules/electron/dist/`) and must stay with any package you distribute.
- **Production npm packages**: listed below. `electron-builder.yml` copies into the app what runs from them; of packages whose code is bundled into the app, it copies the licence files and `package.json`.
- **Native module `coolto-core`** (Windows and macOS packages only): Coolto code that links Rust crates. The direct ones are `aes-gcm`, `napi`, `napi-derive` and `napi-build`; `native/coolto-core/Cargo.lock` pins all of them. That file holds no licence data and the crate sources were not available locally, so their licences are **not confirmed**.

## Direct dependencies

| Package | Version | Licence |
| --- | --- | --- |
| @earendil-works/pi-agent-core | 0.84.2 | MIT |
| @earendil-works/pi-ai | 0.84.2 | MIT |
| @fontsource/inter | 5.3.2 | OFL-1.1 |
| @lucide/vue | 1.95.0 | ISC; icons derived from Feather are MIT |
| @napi-rs/canvas | 1.2.1 | MIT |
| @vueuse/core | 14.4.0 | MIT |
| dompurify | 3.5.2 | MPL-2.0 or Apache-2.0 |
| electron-updater | 6.8.12 | MIT |
| mammoth | 1.13.1 | BSD-2-Clause |
| markdown-it | 14.3.4 | MIT |
| marked | 18.4.4 | MIT |
| motion-v | 2.15.0 | MIT |
| pdfjs-dist | 6.2.108 | Apache-2.0, with the parts listed below |
| tesseract.js | 7.0.0 | Apache-2.0 |
| tesseract.js-core | 7.0.0 | Apache-2.0 |
| vue | 3.5.48 | MIT |

`pdfjs-dist` also ships files under other terms. Each folder contains the full text:

| Part of `node_modules/pdfjs-dist/` | Terms |
| --- | --- |
| `cmaps/` | Adobe Systems; BSD-style terms in `cmaps/LICENSE` |
| `standard_fonts/Foxit*` | The PDFium Authors; BSD-style terms in `LICENSE_FOXIT` |
| `standard_fonts/LiberationSans*` | SIL OFL 1.1, `LICENSE_LIBERATION` |
| `iccs/` | CC0 1.0 |
| `wasm/` | OpenJPEG (BSD-2-Clause), PDFium JBIG2 (BSD-style), qcms (MIT-style) and Mozilla wrappers; see the `LICENSE_*` files there |

## All production packages

These are the 199 distinct package versions in `package-lock.json` that are not marked as development-only. They include optional packages for other platforms, so one installation contains fewer.

Notes on particular entries:

- `dompurify` and `jszip` offer a choice of licences. Coolto relies on Apache-2.0 for `dompurify` and MIT for `jszip`.
- `duck` states only "BSD"; its licence file has the two-clause text.
- These installed packages state a licence in `package.json` but include no separate licence file: `@aws-sdk/credential-provider-http`, `@aws-sdk/credential-provider-login`, `@aws-sdk/nested-clients`, `@earendil-works/pi-agent-core`, `@earendil-works/pi-ai`, `@earendil-works/pi-telemetry`, `@napi-rs/canvas-win32-x64-msvc`, `data-uri-to-buffer`, `dingbat-to-unicode`, `isarray`, `lazy-val`, `tr46`.

### MIT (114)

@anthropic-ai/sdk@0.91.1, @babel/helper-string-parser@7.29.20, @babel/helper-validator-identifier@7.29.20, @babel/parser@7.29.21, @babel/runtime@7.29.20, @babel/types@7.29.20, @earendil-works/pi-agent-core@0.84.2, @earendil-works/pi-ai@0.84.2, @earendil-works/pi-telemetry@0.84.4, @jridgewell/sourcemap-codec@1.6.0, @napi-rs/canvas-android-arm64@1.2.1, @napi-rs/canvas-darwin-arm64@1.2.1, @napi-rs/canvas-darwin-x64@1.2.1, @napi-rs/canvas-linux-arm-gnueabihf@1.2.1, @napi-rs/canvas-linux-arm64-gnu@1.2.1, @napi-rs/canvas-linux-arm64-musl@1.2.1, @napi-rs/canvas-linux-riscv64-gnu@1.2.1, @napi-rs/canvas-linux-x64-gnu@1.2.1, @napi-rs/canvas-linux-x64-musl@1.2.1, @napi-rs/canvas-win32-arm64-msvc@1.2.1, @napi-rs/canvas-win32-x64-msvc@1.2.1, @napi-rs/canvas@1.2.1, @types/node@24.10.1, @types/retry@0.12.0, @types/trusted-types@2.0.7, @types/web-bluetooth@0.0.21, @vue/compiler-core@3.5.48, @vue/compiler-dom@3.5.48, @vue/compiler-sfc@3.5.48, @vue/compiler-ssr@3.5.48, @vue/reactivity@3.5.48, @vue/runtime-core@3.5.48, @vue/runtime-dom@3.5.48, @vue/server-renderer@3.5.48, @vue/shared@3.5.48, @vueuse/core@14.4.0, @vueuse/metadata@14.4.0, @vueuse/shared@14.4.0, @xmldom/xmldom@0.8.15, agent-base@7.1.4, base64-js@1.5.1, bignumber.js@9.3.1, bmp-js@0.1.0, bowser@2.15.1, builder-util-runtime@9.7.1, core-util-is@1.0.3, csstype@3.2.4, data-uri-to-buffer@4.0.1, debug@4.4.3, electron-updater@6.8.12, estree-walker@2.0.2, extend@3.0.2, fetch-blob@3.2.0, formdata-polyfill@4.0.10, framer-motion@15.0.3, fs-extra@10.1.0, hey-listen@1.0.8, http-proxy-agent@7.0.2, https-proxy-agent@7.0.6, ignore@7.0.5, immediate@3.0.6, is-url@1.2.4, isarray@1.0.0, js-yaml@4.3.3, json-bigint@1.0.0, json-schema-to-ts@3.1.1, jsonfile@6.2.1, jwa@2.0.2, jws@4.0.1, lazy-val@1.0.5, lie@3.3.0, linkify-it@5.0.4, lodash.escaperegexp@4.1.2, lodash.isequal@4.5.0, magic-string@0.30.21, markdown-it@14.3.4, marked@18.4.4, mdurl@2.1.0, motion-dom@15.0.3, motion-utils@15.0.0, motion-v@2.15.0, ms@2.1.3, nanoid@3.3.20, node-domexception@1.0.0, node-fetch@2.7.0, node-fetch@3.3.2, opencollective-postinstall@2.0.3, p-retry@4.6.2, partial-json@0.1.7, postcss@8.5.35, process-nextick-args@2.0.1, punycode.js@2.3.1, readable-stream@2.3.8, regenerator-runtime@0.13.11, retry@0.13.1, safe-buffer@5.1.2, safe-buffer@5.2.1, setimmediate@1.0.5, string_decoder@1.1.1, tiny-typed-emitter@2.1.0, tr46@0.0.3, ts-algebra@2.0.0, typebox@1.3.7, uc.micro@2.1.0, underscore@1.13.9, undici-types@7.16.0, universalify@2.0.1, util-deprecate@1.0.2, vue@3.5.48, web-streams-polyfill@3.3.3, whatwg-url@5.0.0, ws@8.23.4, xmlbuilder@10.1.1, zlibjs@0.3.1

### Apache-2.0 (50)

@aws-crypto/sha256-browser@5.2.0, @aws-crypto/sha256-js@5.2.0, @aws-crypto/supports-web-crypto@5.2.0, @aws-crypto/util@5.2.0, @aws-sdk/client-bedrock-runtime@3.1048.0, @aws-sdk/core@3.982.2, @aws-sdk/credential-provider-env@3.972.91, @aws-sdk/credential-provider-http@3.973.2, @aws-sdk/credential-provider-ini@3.974.2, @aws-sdk/credential-provider-login@3.973.2, @aws-sdk/credential-provider-node@3.973.2, @aws-sdk/credential-provider-process@3.972.91, @aws-sdk/credential-provider-sso@3.974.2, @aws-sdk/credential-provider-web-identity@3.973.2, @aws-sdk/eventstream-handler-node@3.972.46, @aws-sdk/middleware-eventstream@3.972.42, @aws-sdk/middleware-websocket@3.972.73, @aws-sdk/nested-clients@3.998.10, @aws-sdk/signature-v4-multi-region@3.996.53, @aws-sdk/token-providers@3.1048.0, @aws-sdk/token-providers@3.1195.0, @aws-sdk/types@3.975.2, @aws-sdk/util-locate-window@3.965.10, @aws-sdk/xml-builder@3.972.45, @aws/lambda-invoke-store@0.3.0, @google/genai@1.52.0, @opentelemetry/api@1.9.0, @smithy/core@3.43.3, @smithy/credential-provider-imds@4.6.0, @smithy/fetch-http-handler@5.8.1, @smithy/is-array-buffer@2.2.0, @smithy/node-http-handler@4.14.2, @smithy/node-http-handler@4.7.3, @smithy/signature-v4@5.7.6, @smithy/types@4.21.0, @smithy/util-buffer-from@2.2.0, @smithy/util-utf8@2.3.0, ecdsa-sig-formatter@1.0.11, gaxios@7.3.1, gcp-metadata@8.1.2, google-auth-library@10.9.1, google-logging-utils@1.1.3, idb-keyval@6.3.0, long@5.3.2, openai@6.40.0, pdfjs-dist@6.2.108, tesseract.js-core@7.0.0, tesseract.js@7.0.0, typescript@5.9.3, wasm-feature-detect@1.10.1

### BSD-3-Clause (13)

@protobufjs/aspromise@1.1.2, @protobufjs/base64@1.1.2, @protobufjs/codegen@2.0.5, @protobufjs/eventemitter@1.1.1, @protobufjs/fetch@1.1.1, @protobufjs/float@1.0.2, @protobufjs/path@1.1.2, @protobufjs/pool@1.1.0, @protobufjs/utf8@1.1.2, buffer-equal-constant-time@1.0.1, diff@8.0.4, protobufjs@7.6.6, source-map-js@1.3.0

### BSD-2-Clause (7)

dingbat-to-unicode@1.0.2, entities@4.5.0, entities@7.0.1, lop@0.4.2, mammoth@1.13.1, option@0.2.4, webidl-conversions@3.0.1

### ISC (5)

@lucide/vue@1.95.0, inherits@2.0.4, picocolors@1.1.1, semver@7.8.6, yaml@2.9.0

### OFL-1.1 (1)

@fontsource/inter@5.3.2

### (MPL-2.0 OR Apache-2.0) (1)

dompurify@3.5.2

### BSD (1)

duck@0.1.12

### Python-2.0 (1)

argparse@2.0.1

### (MIT OR GPL-3.0-or-later) (1)

jszip@3.10.2

### (MIT AND Zlib) (1)

pako@1.0.11

### BlueOak-1.0.0 (2)

graceful-fs@4.2.12, sax@1.8.1

### 0BSD (1)

tslib@2.9.1

### PSF-2.0 (1)

argparse@3.0.5
