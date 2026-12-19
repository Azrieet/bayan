# Bayan · بيان

**A private AI assistant for Arabic and English that runs entirely on your computer.**

**Own your data — بياناتك ملكك.**

Bayan is a desktop app that runs open models from Hugging Face on your own hardware with
[llama.cpp](https://github.com/ggml-org/llama.cpp). No account, no cloud, no tracking.

- 💬 Chat in Arabic and English with a full right-to-left interface
- 🧠 Hardware check that recommends models your computer can actually run
- 🤗 Hugging Face catalogue: curated picks (Qwen3, ALLaM) plus search across all GGUF models
- 🆕 “Check for new models”: recent releases from known makers that Bayan's engine can run
- 📄 Chat with your PDF, Word, Excel and text files, with citations
- 🪄 Skills: teach it to do a certain thing in a certain way, and attach the files it should know (a return policy, a price list), in the chat or as a real PowerPoint, Word or Excel file (your company’s template, for example)
- 🔒 Your data: one open folder, backup/export, a log of every network request, offline mode, and a kill switch that erases everything and uninstalls the app

User guides: [English](docs/USER_GUIDE.en.md) · [العربية](docs/USER_GUIDE.ar.md) (also inside the app under **Help & guide**).

---

## For developers

### Requirements

- Node.js 22+ and npm
- Windows 10/11 x64. Electron and node-llama-cpp also support macOS and Linux, but the installer config targets Windows for now.
- No Python, CUDA Toolkit or C++ compiler is needed. node-llama-cpp ships prebuilt CUDA, Vulkan and CPU binaries.

### Commands

```bash
npm install
npm run dev        # run with hot reload
npm run build      # bundle main, preload and UI into out/
npm start          # run the built app
npm run typecheck
npm run e2e        # drive the built app end to end (downloads a 0.6B test model)
npm run dist       # build the Windows installer and portable exe into release/
npm run dist:linux # build the Linux .deb into release/ (works from Windows too)
npm run test:security   # attack the built app with hostile files, replies and calls
npm run test:office     # build sample Office files; scripts/open-in-office.ps1 opens them in Office
node scripts/test-ui.mjs <empty folder> <model.gguf>   # clicks through every page and button, in both languages (use a 3B model or bigger)
node scripts/test-replies.mjs <empty folder> <model.gguf>   # replies come in the right language, and the translator translates
node scripts/test-formats.mjs <model.gguf>   # a model is spoken to in its own chat format
node scripts/test-language.mjs   # which language a reply should be in
node scripts/test-skill-files.mjs   # files saved with a skill: editor, sharing, backup, and whether models use them
node scripts/test-docs.mjs   # checks what real models write: figures, codes, languages, skill rules
node scripts/test-new-models.mjs <empty folder>   # "Check for new models" against the real Hugging Face
node scripts/test-full.mjs   # everything end to end with real models (see the file for arguments)
```

**Signing:** builds are unsigned unless a code-signing certificate is provided through environment variables. Unsigned builds trigger the Windows SmartScreen warning. See [docs/SIGNING.md](docs/SIGNING.md).

> npm 11+ may skip install scripts. If `node_modules/electron/dist` is missing after installing, run `node node_modules/electron/install.js`.

### How it's built

| Layer | Tech |
|---|---|
| Shell | Electron (sandboxed renderer, context isolation, network blocked for the UI) |
| Inference | node-llama-cpp: CUDA → Vulkan/Metal → CPU, chosen automatically |
| UI | React, Tailwind CSS v4, zustand, IBM Plex Sans Arabic and Inter bundled locally |
| Making files | The model writes JSON held to a grammar; pptxgenjs, docx and write-excel-file build the file, and company templates are filled through their own layouts |
| Documents | pdf.js and mammoth for text, BGE-M3 embeddings plus Arabic-aware BM25 for retrieval |
| Storage | Plain JSON files and GGUF models in one data folder |

```
src/
├── main/          Electron main process
│   ├── index.ts     window, security, network lockdown
│   ├── ipc.ts       the API the UI calls (typed in shared/types.ts)
│   ├── llm.ts       model loading, streaming chat, embeddings
│   ├── discover.ts  "Check for new models"
│   ├── models.ts    installed models, Hugging Face search, resumable downloads
│   ├── device.ts    hardware check and device tier
│   ├── docs.ts      document parsing, chunking, retrieval
│   ├── chat.ts      conversations and generation
│   ├── skills.ts    skills: instructions, attached files, design, templates, import/export
│   ├── office/      builds PowerPoint, Word and Excel files
│   ├── files.ts     the files the model made
│   ├── data.ts      own-your-data: backup, move, delete
│   ├── kill.ts      kill switch: erase all data, uninstall, quit
│   ├── net.ts       the single logged gateway to the internet
│   └── catalog.ts   curated model list
├── preload/       contextBridge → window.bayan
├── shared/        types, presets, fit/tier logic
└── renderer/      React UI (pages, components, i18n ar/en)
```

### Privacy model

1. The renderer cannot make network requests. Every request is cancelled at the session level, including `file://server/share` addresses, which would make Windows send the user’s login. A strict CSP is set, and pictures in model replies are never loaded.
2. The main process reaches the internet only through `net.ts`, which allows `huggingface.co` / `hf.co` hosts only, respects offline mode, and writes every request to `network-log.json`. Finished model downloads are compared with the SHA-256 Hugging Face publishes.
3. Temporary chats, and documents attached to them, are never written to disk.
4. The Hugging Face token is encrypted with Electron `safeStorage` (DPAPI on Windows).
