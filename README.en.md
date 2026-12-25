# Coolto

[中文](README.md) | **English**

Coolto is a desktop app for job seekers. It helps you organise your experience, compare it with a job description (JD), generate a one-page resume, and keep track of every application.

![The main window of Coolto: on the left a chat in which the user asks for a resume for one job, on the right a preview of the finished one-page A4 resume](docs/images/resume-chat-en.png)

The people, companies, figures and replies in the pictures were written for demonstration; none of them are real.

- **Who it is for**: people who are looking for a job and are willing to bring their own large-model API. There is no Coolto account and the app itself is free; you pay your model provider directly.
- **What stays on your computer**: experiences, JDs, resumes, application records, materials and chats. The version in this repository has no Coolto cloud and no cloud sync.
- **What leaves your computer**: when you ask the Agent to do something, the content it needs is sent to the model endpoint you configured. Other network use is listed under [Privacy and safety](#privacy-and-safety).

Technically it is an Electron + Vue 3 desktop program with a local Agent written in TypeScript. The code is MIT licensed.

The app interface is available in Chinese and English. It starts in Chinese on a Chinese system and in English on any other; to switch, open the account menu at the bottom of the sidebar. Most project documents are in Chinese; issues and pull requests in English are welcome.

## Quick start

If a version under [Releases](https://github.com/JsChen766/coolto-desktop/releases) comes with an installer, you can download that instead. Versions without one have to be run from source, as described here.

The installers have no developer signature, so the system shows a security warning the first time:

- Windows: choose "More info", then "Run anyway".
- macOS: open the app once and close the message, then choose "Open Anyway" under System Settings → Privacy & Security. The button stays there for about an hour. If an update makes macOS ask for keychain access, choose "Always Allow".

You need [Git](https://git-scm.com/) and [Node.js](https://nodejs.org/) 22.13 or newer. The commands are the same on Windows (cmd or PowerShell), macOS and Linux:

```text
git clone https://github.com/JsChen766/coolto-desktop.git
cd coolto-desktop
npm install
npm run desktop:dev
```

When the window opens:

1. Paste your API key on the first page and select "Connect"; for Ollama, LM Studio and the like on your computer, let the app detect them and pick a model. You can also look around without a key and connect one later in **Settings → AI provider** (设置 → AI 接口). See [Configuring a model](#configuring-a-model).
2. Go back to the chat and drop in the resume you already have (PDF, DOCX, TXT or MD): one card saves the original file, your personal information and your experiences. A first resume in PDF or DOCX is organised as soon as you drop it, with nothing to type; with no model connected yet it is kept as it is, ready to send with an application. You can also just say what you want, or paste a JD and ask how well you match.
3. When the Agent has something to save, an approval card appears. Nothing on the card is written until you accept it.

If it does not start, check these first:

| Symptom | What to do |
| --- | --- |
| Syntax or module errors during install or start | Run `node -v` and make sure it is 22.13 or newer |
| `npm install` hangs while downloading Electron | A network problem. Set the environment variable `ELECTRON_MIRROR` to a mirror you trust and try again |
| Starting it again opens no new window | Only one instance can run, so the existing window is shown instead. After you close the window the app may still be in the system tray |

## Main features

The sidebar follows the order of a job search, with the chat history below:

- **New chat**: give the Agent a task in plain language. Supports attachments, pasted screenshots, streaming replies, visible tool steps and approval cards. Earlier chats can be searched.
- **Today**: what the app opens with: the next step, upcoming interviews, applications without an answer, reminders that are due, deadlines for answering an offer or taking a test, and jobs you have not applied to yet; it also says when a company you follow has new jobs. After you accept an offer, the other open offers and interviews can be wrapped up in one go, and that can be undone. Until a model is connected and something is saved, the app opens at the chat, which helps you get started.

  ![The Today page: the next step at the top, then a line about connecting a mailbox, upcoming interviews, due reminders and jobs not yet applied to](docs/images/today-en.png)

- **Find jobs**: "Search jobs" looks for public postings by role and city and needs no model; you can follow a company's careers page, or open job sites in the built-in browser and choose "Save job" when one fits. The city box understands forms such as 上海或远程 (Shanghai or remote) and 北上广深; when results state a monthly pay you can narrow them to a least amount, and jobs that state none stay listed. When adding a job you can paste a screenshot of it (read on your computer), and several jobs in one text or a set of links can be saved at once. When you see a job in your own browser, select all on its page, copy, then press Ctrl+V (⌘V on macOS) and Enter in Coolto to save it; this has only been tried on imitation pages, so check what was saved. "My jobs" holds the jobs you saved. Each job can get a match analysis that lists matches, gaps and the evidence for them, and a resume written for it.

  ![A match report: a total of 89.6, the scores for skills, experience, education and overall impression, and for each strength the sentence from your experiences it is based on](docs/images/match-report-en.png)

- **Apply**: one panel shows what the posting asks for, lets you choose how to apply and which resume to use, and drafts a greeting or an email, then opens the application page or your mail program. Sending and submitting are your own clicks; afterwards choose "I applied" to keep a record. With several saved jobs you can apply in a row: once one is recorded the next one opens, and you can close the panel and continue later. For a referral you can note who referred you and the code, and choose "Fill in this form" from the panel; for an email application you can copy the resume file and paste it into your mail as an attachment (Windows and macOS; not tried on a real Mac). To fill in forms in your own browser, open the "Fill window", which stays on top and copies your details, experiences, saved answers and drafted text with one click.
- **Built-in browser**: on an application form, one click on "Fill in this form" starts filling, and fields you have already typed into are left as they are; accept or reject each value it filled, and it lists what is left for you. A form embedded from another site can be opened on its own to be filled. Submitting and agreeing to terms are your own clicks; after you submit, one click records the application.

  ![The built-in browser: an application form on a careers page has been filled in, each field has accept and reject buttons, and the form is not submitted](docs/images/agent-browser-en.png)

- **Applications**: view applications as a board or calendar; a record needs only the company and the role. Record interviews, notes, reminders and offers, choose "Prepare interview questions" to have the assistant prepare from the job and the resume you sent, see reply and interview rates, and undo a deleted application within 12 seconds. Interviews remind you 1 day and 1 hour ahead by default, and your own reminders for an interview move when it is rescheduled. Applications kept in a spreadsheet can be brought in at once with "Import a spreadsheet" (paste, or choose a `.csv` or `.xlsx` file), undone as a batch (the latest imports can still be undone in the same window after a restart), and exported as `.csv`. After an interview, record the result with one click on its board card; an offer can be accepted right in the offer comparison. Intern pay by the day or hour is compared by the month, at 21.75 days a month. When an email, text or chat message arrives, choose "Paste a message" to recognise a status change or an interview time; the salary, city and reply deadline found in an offer message are saved together after you check them. A message that moves an interview is recognised too, and when it is not clear which interview it means, you choose. Text in a screenshot of a message can be read on your computer. Buttons such as "Write a reply" draft a confirmation, another time, an accept or decline of an offer, a thank-you or a follow-up from what is already recorded, without a model; you copy it or open a mail draft and send it yourself.

  You can also connect a mailbox with its address and an authorization code under **Settings → Mail & calendar** (QQ, 163, 126, Sina, company mail, Gmail, iCloud and others). While the app is open it looks into the inbox about every 20 minutes, only reading, never changing or sending anything; what it takes for an interview, test, result or offer notice appears under Today and is written only after you check it. No model is used to recognise it, and mail is not sent to a model automatically. This has **not been verified with any real mailbox**; personal Microsoft mailboxes such as Outlook and Hotmail cannot use an authorization code, so use "Paste a message" for them.

  ![The application board in the dark theme: columns for to apply, applied, screening, interviews and outcome, with the company, role, interview date and reminder on each card](docs/images/application-board-en.png)

- **My materials**: resumes, experiences, personal information, saved answers and files are the tabs of one page. Experiences are reusable material, with search, filters, archive and restore; earlier versions can be compared and brought back, and one experience can be used in many resumes. Files keeps PDF, DOCX, TXT, MD, PNG and JPG files on your computer, and text in images is read by local Chinese and English OCR.

  ![My experiences: work, projects and education in order of time on the left, and the dates, organization, tags and text of the selected experience on the right](docs/images/experience-library-en.png)

- **Background tasks**: let the Agent do something that takes a while in the built-in browser. Periodic inbox checks and automatic job searches can no longer be set up: connect your mailbox with an authorization code to have notices found, and use search, followed companies and applying in a row to find jobs. Tasks set up earlier keep running and can be viewed and stopped. Before it starts, you read what it will do, what it will not do and when it stops. Each job found by an earlier job search task can be saved, applied to or dismissed. You can pause or stop a task at any time. Tasks run only while the app is open. While one is running or needs you, a line appears at the bottom of the sidebar; otherwise they are under **Settings → General**.

**Resumes** can be general or aimed at one JD. The content must be traceable to your experiences and numbers need a source; a complete resume on one page is marked “Ready to use”, and saving or exporting it takes one click. The preview says what could still be better, such as a page that is not full, and “Improve layout” works on that when you ask for it. Preview, saving and PDF export use the same version, laid out as one A4 page.

The interface has light and dark themes.

## Configuring a model

Paste a key and select "Connect". Coolto recognizes the service from the shape of the key on this computer (you choose when several fit; the key is never tried at one service after another), reads which models you can use, picks a suitable one, tests it and saves it. You can also choose the model yourself. Several services can stay connected; switch between them in **Settings → AI provider** without entering the keys again. The same page shows the model usage on this computer (requests and tokens; an amount is estimated only from prices you enter, and your provider's bill counts). When the model returns an error, the next steps are offered beside it, such as changing the model or going on with another saved service.

Coolto uses the OpenAI Chat Completions format: it sends streaming requests to `<base URL>/chat/completions`. The model must support **tool calling**.

| Service | Base URL | Notes |
| --- | --- | --- |
| DeepSeek | `https://api.deepseek.com` | The default. The live-model evaluations recorded in this repository used `deepseek-v4-flash`. The app pre-fills `deepseek-flash`; a saved `deepseek-chat` or `deepseek-reasoner`, which the provider has switched off, is replaced by it |
| Ollama, LM Studio and others on this computer | For example `http://localhost:11434/v1` | The API key can stay empty, also for a server in your local network. Choose one of the models you have downloaded |
| OpenAI | `https://api.openai.com/v1` | Request parameters follow OpenAI's rules. **Not verified with a real account** |
| Qwen, Doubao, Kimi, Zhipu, MiniMax, SiliconFlow, Baidu Qianfan, Tencent Hunyuan, Claude, Gemini, OpenRouter | Choose it from the list; the address is filled in | Addresses and key pages were checked. **Not verified one by one with real accounts** |
| Other compatible services | The address the provider gives you, usually ending in `/v1` | Entered under "Advanced". Only common parameters are sent. **Not verified one by one** |

Coolto picks the request parameters from the base URL: DeepSeek gets its own, well-known providers get those in a built-in catalogue, and an address it does not know gets only `max_tokens: 16384` and `temperature: 0.1`. If the service says `max_tokens` is too large, lower it with the environment variable `LLM_MAX_TOKENS`.

**Choose a model with a large context window, preferably 128k or more.** Coolto sends the model only the rules and tools the work at hand needs. Before any history is added that is about 3,000 tokens for an ordinary chat, 6,000 for saving or matching a job, 10,000 for filling in a web page, 11,000 for putting material into your experiences and 16,000 for writing a resume (by Coolto's own estimate). A 32k model can chat, save jobs and match them, but is tight for writing a resume; an 8k model cannot work. For an address it does not know, Coolto assumes a window of 128,000 tokens when deciding when to compress history; in Ollama or LM Studio you have to raise the context there to 64k or more. If you know the real window of a model, you can also enter it in the AI settings.

The base URL may start with `http://`. Use `https://` for anything that is not on your own machine; otherwise the key and your content travel unencrypted.

### Pre-filling with .env (optional)

When running from source you can also put a `.env` file in the repository root. Copy the example first:

| Terminal | Command |
| --- | --- |
| Windows cmd | `copy .env.example .env` |
| PowerShell | `Copy-Item .env.example .env` |
| macOS / Linux | `cp .env.example .env` |

Then fill in `LLM_BASE_URL`, `LLM_API_KEY` and `LLM_MODEL`. Values saved in Settings take precedence over `.env`. Never commit `.env`.

The program also reads `OPENAI_BASE_URL`, `OPENAI_API_KEY` and `DEEPSEEK_API_KEY`, and sends each key only to its own provider. With only `OPENAI_API_KEY` set, it uses OpenAI with the model `gpt-5.6-luna`; with both keys set, it uses DeepSeek. For any other service, use `LLM_BASE_URL` with `LLM_API_KEY`.

## Privacy and safety

### Where data is stored

Data lives in Electron's user data folder. The installed app and the app run from source use the same one:

- Windows: `%APPDATA%\coolto-local-agent`
- macOS: `~/Library/Application Support/coolto-local-agent`
- Linux: `~/.config/coolto-local-agent`

A [local trial package](#building-and-packaging) that you build yourself uses `Coolto Local` next to it, and the two do not share data. Uninstalling the app does not delete your data.

To try things with separate data, name a folder when you start the app (both `--` are needed):

```text
npm run desktop:dev -- -- --user-data-dir=local-qa-data/my-profile
```

Git ignores `local-qa-data/`. Quit the app and delete the folder, and the trial data is gone.

Business data, chats, drafts, materials and the API key are stored encrypted, and so are the authorization code of a connected mailbox and the text of the notices found in it, with keys protected by the operating system (Windows DPAPI, macOS Keychain, Linux keyring). Model usage records only counts of requests and tokens, no content, and is not encrypted. This stops someone from simply copying the files and reading them. It does not stop malicious software running as your user. On Linux without a keyring, the version run from source falls back to plain text.

Cookies from the built-in browser, meaning your logins on websites, are stored by Chromium. Cookie encryption is switched on only in packaged builds, not when running from source.

**Settings → Privacy & data** lets you export, restore or clear the data on this computer. Coolto keeps no copy in any cloud, so export before you change or reinstall your computer, then choose "Restore from an export" on the new one. A restore only adds; it never overwrites or deletes what is already there.

The export is encrypted with a passphrase you choose. **Without the passphrase it cannot be opened.** The API key, mailbox access (including authorization codes), model usage, sign-ins in the built-in browser and calendar links are not included and have to be set up again.

To look inside a file, decrypt it from the source folder (run `npm install` first):

```text
npm run export:decrypt -- "<export file>" "<output file.json>"
```

It asks for the passphrase without showing it. The output is **unencrypted** JSON and never overwrites a file.

### When it uses the network

| Situation | Where it goes |
| --- | --- |
| The Agent works on a task | Your configured model endpoint. This includes the current chat and any experience, JD, resume or material text the task needs |
| You give it a job or web page link | That website. When a job page only shows its text in a browser (Moka, Feishu, Beisen and others), the app opens it in a window you do not see, without the sign-ins or cookies of the built-in browser, and closes it after reading; scripts and other things the page asks for are requested from their public https addresses |
| Searching for jobs | The public listings of Tencent, DiDi and Baidu, the NCSS graduate job service, Workable, Himalayas, Jobicy and the Hong Kong government. Only the keyword and city are sent; no model is involved |
| Looking at companies you follow, or a background task reading jobs | The public careers page of that company (Greenhouse, Lever, Ashby, SmartRecruiters, Workday, Workable, Recruitee, Personio, Teamtailor or Moka). Followed companies are read every 6 hours while the app is open; you can turn this off; searching for jobs also reads a followed company right away when it has not been read yet |
| Using the built-in browser | Sites you or the Agent open. Text that is not a URL typed into the address bar is searched on Bing |
| Connecting a mailbox with an authorization code (optional) | Directly to port 993 of the mail server you choose (IMAP, encrypted), reading only. The system proxy is not used |
| Letting the assistant read a directly connected Gmail or Outlook (only if you set it up before) | Google or Microsoft, with read permission only. It uses your own OAuth client ID, and what is read is sent to the model endpoint you configured |
| You click "Check for updates" (installed builds only) | GitHub Releases. Nothing is checked at startup, and downloading and installing each need their own click |

There is a local diagnostics log (`diagnostics/events.jsonl` in the user data folder). It records actions and outcomes only, without your content or keys, and is not uploaded.

### Who decides

- The app has a single Agent. It can only prepare proposals. The code that performs writes is not in the model's tool list; you decide on the approval card whether it runs.
- There is one exception. When you upload a file, point to a web page or send experience text and ask for it to be organised, the relevant text is saved to the matching experience without asking again for each item. Each import leaves one revision entry.
- **It does not submit applications for you.** The Agent has no tool for it, and its browser actions cannot click submit or send buttons: the last step is your own click. On a web page it presses only the buttons and choices it recognizes as harmless (mail sites follow a read-only rule of their own); the rest are framed on the page and left to you. It can check the job, resume and page beforehand, and note the application once you have sent it.
- Logins, passwords, verification codes, legal declarations and sensitive questions are always left to you.
- Web pages, JDs and emails are treated as information, not as instructions. A model can still be misled, so read the card before you approve it.

To report a vulnerability, see [SECURITY.md](SECURITY.md). Please do not open a public issue.

## Known limits

- **There is no dedicated interview training or mock interview.** "Prepare interview questions" asks the model for questions and advice in the chat; an "interview" under Applications is a schedule entry with notes.
- **It does not remember the form fields of each job site.** The app can store common answers you have confirmed, but it has no per-site memory of form structure.
- **Job site support is limited.** BOSS Zhipin, JobsDB Hong Kong and LinkedIn are only "candidates": the Agent can read and match there, but cannot fill in, upload or submit. The public sources used to find jobs are not verified places to apply. See the [site support boundary](local-docs/site-support-boundary.md) (Chinese).
- **Form filling has been tried only on local test pages and on copies of 14 real application forms saved to disk, never on a live recruiting site.** Check the form yourself before you submit it. When a form does not show that another step follows, its "Next" button is left to you as well, and the next page is filled in after your click. A site that shows a wrong step count, or gives its submit button an unusual name, may still not be recognized. Which buttons count as harmless, and what is blocked after filling in or clicking, are decided by rules, so not every page is guaranteed to be stopped, and an ordinary button may be left to you.
- **Mailbox connections have not been verified with real accounts.** The authorization code way has only run against a fake mail server on this computer. It reads the inbox only and does not use the system proxy (from mainland China, Gmail is then likely out of reach); vaguely worded notices may be missed or mistaken. Personal Microsoft mailboxes cannot use an authorization code. Connecting Gmail or Outlook directly, with your own client ID, is shown only to those who set it up before: Google's testing mode asks you to sign in again every 7 days, and Outlook needs an Azure account. To set up nothing, paste the email into the chat or use “Paste a message”, or drop an `.eml` file there. Mailboxes are checked only while the app is open.
- A chat attachment can be at most 20 MB. Text in a scanned PDF is read on your computer and may contain mistakes, so check it.
- A data export can be at most 256 MB and includes the files kept under Files. A separate `coolto-materials-backup.json` from an older version can be opened with "Restore from an export" too; it is **not encrypted**, so keep it somewhere safe.
- Only one chat generates an answer at a time; messages to other chats wait in line. At most 200 experiences and 100 resumes can be active; archived ones do not count.
- Writing straight to the system calendar works only in the installed macOS app. Otherwise you can save an interview as an `.ics` file and open it in your calendar app; to remove it later, delete it there yourself.
- On Linux, only running from source and an AppImage smoke test have been done, not full acceptance.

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
| Just trying a packaged build on this computer | `npm run package:win:local` or `npm run package:mac:local` | None. You get a folder that needs no installation, without the integrity protection of a release |

Before you package:

- **Change the update source before you distribute your own version.** `publish` in `electron-builder.yml` points to the GitHub Releases of this repository. If you leave it, people who click "Check for updates" will install this repository's version.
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

`npm run qa:browser-agent` is an end-to-end check that needs no API key. It drives local test pages in a real Electron window. The other scripts are listed in [CONTRIBUTING.md](CONTRIBUTING.md) (Chinese).

## Contributing

First-time contributors are welcome. Fork the repository and open a pull request against `main`; `npm run check` must pass first. Read [CONTRIBUTING.md](CONTRIBUTING.md) (Chinese, with an English summary) and the [Code of Conduct](CODE_OF_CONDUCT.md), then look for a task in [Issues](https://github.com/JsChen766/coolto-desktop/issues). Product positioning is described in [PRODUCT.md](PRODUCT.md) (Chinese).

## Licence

The project's code is under the [MIT licence](LICENSE). Third-party components and assets have their own terms, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The resume template uses Noto Serif SC and Liberation Serif, both under the SIL OFL 1.1.
