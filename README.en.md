# Coolto

[中文](README.md) | **English**

Coolto is a desktop app for job seekers. It helps you organise your experience, compare it with a job description (JD), generate a one-page resume, and keep track of every application.

- **Who it is for**: people who are looking for a job and are willing to bring their own large-model API. There is no Coolto account and the app itself is free; you pay your model provider directly.
- **What stays on your computer**: experiences, JDs, resumes, application records, materials and chats. The version in this repository has no Coolto cloud and no cloud sync.
- **What leaves your computer**: when you ask the Agent to do something, the content it needs is sent to the model endpoint you configured. Other network use is listed under [Privacy and safety](#privacy-and-safety).

Technically it is an Electron + Vue 3 desktop program with a local Agent written in TypeScript. The code is MIT licensed.

The app interface is available in Chinese and English. It starts in Chinese; to switch, open the account menu at the bottom of the sidebar and choose 切换到英文. Most project documents are in Chinese; issues and pull requests in English are welcome.

## Quick start

You need [Git](https://git-scm.com/) and [Node.js](https://nodejs.org/) 22.13 or newer. The commands are the same on Windows (cmd or PowerShell), macOS and Linux:

```text
git clone https://github.com/JsChen766/coolto-desktop.git
cd coolto-desktop
npm install
npm run desktop:dev
```

When the window opens:

1. Go to **Settings → AI provider** (设置 → AI 接口), enter the base URL, model name and API key, and save. See [Configuring a model](#configuring-a-model).
2. Go back to the chat and say what you want, for example "save the experiences in this resume" (you can attach a PDF, DOCX, TXT or MD file), or paste a JD and ask how well you match.
3. When the Agent has something to save, an approval card appears. Nothing on the card is written until you accept it.

If it does not start, check these first:

| Symptom | What to do |
| --- | --- |
| Syntax or module errors during install or start | Run `node -v` and make sure it is 22.13 or newer |
| `npm install` hangs while downloading Electron | A network problem. Set the environment variable `ELECTRON_MIRROR` to a mirror you trust and try again |
| Starting it again opens no new window | Only one instance can run, so the existing window is shown instead. After you close the window the app may still be in the system tray |

## Main features

The sidebar has six entries:

- **New chat**: give the Agent a task in plain language. Supports attachments, streaming replies, visible tool steps and approval cards.
- **Experience library**: keep your experience as reusable material, with search, filters, archive and restore. One experience can be used in many resumes.
- **Job repository**: store JDs (paste the text or give a public link), resumes, and your own original resume files. It can produce a match analysis from a JD and your experiences, listing matches, gaps and the evidence for them.
- **Material library**: keep PDF, DOCX, TXT, MD, PNG and JPG files on your computer. Text in images is read by local Chinese and English OCR.
- **Application tracker**: view applications as a board, timeline or calendar, and record interviews, notes and reminders.
- **Agent tasks**: run tasks you authorise in the built-in browser, such as reading and filtering one company's public jobs on Greenhouse or Lever. You can pause, take over or stop a task at any time. Tasks run only while the app is open.

**Resumes** can be general or aimed at one JD. The content must be traceable to your experiences and numbers need a source; when a resume does not meet the quality bar, the app says why. Preview, saving and PDF export use the same version, laid out as one A4 page.

The interface has light and dark themes.

## Configuring a model

Coolto uses the OpenAI Chat Completions format: it sends streaming requests to `<base URL>/chat/completions`. The model must support **tool calling**.

| Service | Base URL | Notes |
| --- | --- | --- |
| DeepSeek | `https://api.deepseek.com` | The default. The live-model evaluations recorded in this repository used `deepseek-v4-flash`. The app pre-fills the model name `deepseek-chat`; if the provider says that model does not exist, use a name it currently offers |
| Ollama, LM Studio and others on this computer | For example `http://localhost:11434/v1` | The API key can stay empty. If a key for another service is already saved, Settings asks for one; any few characters will do. Use the name of a model you have downloaded |
| OpenAI | `https://api.openai.com/v1` | Request parameters follow OpenAI's rules. **Not verified with a real account** |
| Other compatible services | The address the provider gives you, usually ending in `/v1` | Only common parameters are sent. **Not verified one by one** |

Coolto picks the request parameters from the base URL: DeepSeek gets its own, well-known providers get those in a built-in catalogue, and an address it does not know gets only `max_tokens: 16384` and `temperature: 0.1`. If the service says `max_tokens` is too large, lower it with the environment variable `LLM_MAX_TOKENS`.

**Choose a model with a large context window, preferably 128k or more.** An ordinary chat uses about 28,000 tokens before any history is added, so a 32k model is very tight and an 8k model cannot work. For an address it does not know, Coolto assumes a window of 128,000 tokens when deciding when to compress history; in Ollama you have to raise the context window yourself.

The base URL may start with `http://`. Use `https://` for anything that is not on your own machine; otherwise the key and your content travel unencrypted.

### Pre-filling with .env (optional)

When running from source you can also put a `.env` file in the repository root. Copy the example first:

| Terminal | Command |
| --- | --- |
| Windows cmd | `copy .env.example .env` |
| PowerShell | `Copy-Item .env.example .env` |
| macOS / Linux | `cp .env.example .env` |

Then fill in `LLM_BASE_URL`, `LLM_API_KEY` and `LLM_MODEL`. Values saved in Settings take precedence over `.env`. Never commit `.env`.

The program also reads `OPENAI_BASE_URL`, `OPENAI_API_KEY` and `DEEPSEEK_API_KEY`, and sends each key only to its own provider. With only `OPENAI_API_KEY` set, it uses OpenAI with the model `gpt-4.1-mini`; with both keys set, it uses DeepSeek. For any other service, use `LLM_BASE_URL` with `LLM_API_KEY`.

## Privacy and safety

### Where data is stored

Data lives in Electron's user data folder. When running from source that is:

- Windows: `%APPDATA%\coolto-local-agent`
- macOS: `~/Library/Application Support/coolto-local-agent`
- Linux: `~/.config/coolto-local-agent`

Business data, chats, drafts, materials and the API key are stored encrypted, with keys protected by the operating system (Windows DPAPI, macOS Keychain, Linux keyring). This stops someone from simply copying the files and reading them. It does not stop malicious software running as your user. On Linux without a keyring, the version run from source falls back to plain text.

Cookies from the built-in browser, meaning your logins on websites, are stored by Chromium. Cookie encryption is switched on only in packaged builds, not when running from source.

**Settings → Privacy & data** lets you export or clear the data on this computer. The export is encrypted with a passphrase you choose. You can decrypt it from the source folder (run `npm install` first):

```text
npm run export:decrypt -- "<export file>" "<output file.json>"
```

It asks for the passphrase without showing it. The output is **unencrypted** JSON, never overwrites a file, and cannot be imported back into the app. Without the passphrase the file cannot be opened.

### When it uses the network

| Situation | Where it goes |
| --- | --- |
| The Agent works on a task | Your configured model endpoint. This includes the current chat and any experience, JD, resume or material text the task needs |
| You give it a job or web page link | That website |
| Reading public job listings | The public Greenhouse or Lever API |
| Using the built-in browser | Sites you or the Agent open. Text that is not a URL typed into the address bar is searched on Bing |
| Connecting Gmail or Outlook (optional; you supply your own OAuth client ID) | Google or Microsoft, with read permission only |
| **Running a packaged, installed build** | It checks `home.coolto.com.cn` for updates at startup; see [Building and packaging](#building-and-packaging). `npm run desktop:dev` does not check |

There is a local diagnostics log (`diagnostics/events.jsonl` in the user data folder). It records actions and outcomes only, without your content or keys, and is not uploaded.

### Who decides

- The app has a single Agent. It can only prepare proposals. The code that performs writes is not in the model's tool list; you decide on the approval card whether it runs.
- There is one exception. When you upload a file, point to a web page or send experience text and ask for it to be organised, the relevant text is saved to the matching experience without asking again for each item. Each import leaves one revision entry.
- **It does not submit an application without your approval.** Ordinary browser actions cannot click submit or send buttons. A controlled submission first asks you to confirm the specific job, resume and page.
- Logins, passwords, verification codes, legal declarations and sensitive questions are always left to you.
- Web pages, JDs and emails are treated as information, not as instructions. A model can still be misled, so read the card before you approve it.

To report a vulnerability, see [SECURITY.md](SECURITY.md). Please do not open a public issue.

## Known limits

- **There is no interview training or mock interview.** An "interview" in the tracker is only a schedule entry with notes.
- **It does not remember the form fields of each job site.** The app can store common answers you have confirmed, but it has no per-site memory of form structure.
- **Job site support is limited.** BOSS Zhipin, JobsDB Hong Kong and LinkedIn are only "candidates": the Agent can read and match there, but cannot fill in, upload or submit. Greenhouse and Lever are used only to find jobs and are not verified places to apply. See the [site support boundary](local-docs/site-support-boundary.md) (Chinese).
- **Controlled form filling and submission has been accepted only on the local test pages in this repository.** Do not treat it as reliable automatic applying.
- Recording an application needs a resume from the resume library. A resume file you added yourself ("original resume") cannot be selected there yet.
- The revision history of an experience shows only the current version. The text before an edit is not kept.
- A chat attachment can be at most 20 MB. Scanned PDFs have no text layer and cannot be read.
- The data export leaves out original files and cannot currently be imported back; decrypting it needs the source setup. Material library backups are **not encrypted**, and can only be restored into the same local data they came from.
- Writing to the system calendar works on macOS only and needs the native module from a packaged build.
- On Linux, only running from source and an AppImage smoke test have been done, not full acceptance.
- `npm run dev` and `npm run logout` belong to an older command-line entry that still requires signing in to a Coolto backend. They do not work in this repository.

## Building and packaging

```text
npm run check
npm run desktop:build
```

`check` runs the template check, line-count check, type checks, unit tests and builds. The installer commands are below; output goes to `dist-electron/`:

| Platform | Command | Extra requirements |
| --- | --- | --- |
| Windows x64 | `npm run package:win` | Rust (rustup) and the MSVC build tools. At the end the script silently installs, starts and uninstalls the app once to verify the installer |
| macOS (Apple silicon required) | `npm run package:mac:dmg` | Rust (rustup) and the Xcode command line tools |
| Linux x64 | `npm run package:linux` | None |

Before you package:

- **Change the update address first.** `publish.url` in `electron-builder.yml` points to `https://home.coolto.com.cn/downloads/`. If you leave it, your build checks there at startup. On Windows, a newer version is downloaded automatically and installed when the app quits, replacing your own build.
- The default configuration has no Windows code signing, and macOS builds get only an ad-hoc signature without notarisation, so the system will show security warnings.

Published versions are under [Releases](https://github.com/JsChen766/coolto-desktop/releases), and changes are listed in [CHANGELOG.md](CHANGELOG.md) (Chinese). When running from source, update with `git pull` followed by `npm install`. Your data is not in the repository folder and is not affected.

## Project layout

| Path | Contents |
| --- | --- |
| `src/agent/` | The Agent, system prompt and model endpoint |
| `src/tools/` | Tools the model can call; the entry is `registry.ts` |
| `src/approvals/`, `src/actions/` | The approval flow and the writes that follow approval |
| `src/desktop/main/` | Electron main process: storage, IPC, built-in browser, updates |
| `src/desktop/preload/` | The controlled API available to the interface |
| `src/desktop/renderer/` | The Vue 3 interface |
| `src/resume/`, `src/experience/`, `src/match/`, `src/jd/`, `src/tracker/`, `src/material/` | Logic for each business area |
| `src/browser/`, `src/agent-task/`, `src/job-scout/`, `src/inbox-signals/` | Site policies, managed tasks, job sources, email signals |
| `native/coolto-core/` | Rust native module, used only for packaging |
| `test/` | Unit tests, run with `node --test`; Electron is not needed |

`npm run qa:browser-agent` is an end-to-end check that needs no API key. It drives local test pages in a real Electron window.

## Contributing

First-time contributors are welcome. Fork the repository and open a pull request against `main`; `npm run check` must pass first. Read [CONTRIBUTING.md](CONTRIBUTING.md) (Chinese, with an English summary) and the [Code of Conduct](CODE_OF_CONDUCT.md), then look for a task in [Issues](https://github.com/JsChen766/coolto-desktop/issues). Product positioning is described in [PRODUCT.md](PRODUCT.md) (Chinese).

## Licence

The project's code is under the [MIT licence](LICENSE). Third-party components and assets have their own terms, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Two font files currently used by the resume template may not be redistributed under MIT; a replacement is in progress.
