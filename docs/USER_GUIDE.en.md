# Bayan user guide

Bayan (بيان) is a private AI assistant for **Arabic and English** that runs **entirely on your computer**. It uses free, open models from [Hugging Face](https://huggingface.co) and keeps your chats and documents on your own device.

> **Own your data.** Bayan has no accounts, no cloud and no tracking. The only time it goes online is when *you* search for or download a model, and every one of those connections is listed on the **Your data** page.

---

## 1. Installing Bayan

**What you need**

| | Minimum | Recommended |
|---|---|---|
| System | Windows 10 or 11 (64-bit) | Windows 11 |
| Memory (RAM) | 8 GB | 16 GB or more |
| Disk space | 3 GB free | 10 GB or more |
| Graphics card | Not required | NVIDIA, AMD or Intel Arc with 6 GB+ of memory |

**Steps**

1. Run **`Bayan-Setup.exe`**.
2. If Windows shows *"Windows protected your PC"*, click **More info**, then **Run anyway**. This appears because the installer isn't code-signed yet.
3. Choose where to install, then click **Install**.
4. Open Bayan from the Start menu or the desktop shortcut.

The installer contains **no AI models**, which keeps it small. You download one model during setup (step 3 below).

---

## 2. First launch: the setup guide

When you open Bayan for the first time, a four-step guide walks you through setup:

1. **Welcome.** Choose **العربية** or **English**. The whole app switches direction (right-to-left for Arabic). You can change this later in the sidebar or in Settings.
2. **Your device.** Bayan checks your processor, memory, graphics card and free disk space. This check runs on your computer only. It then places your device in a class:
   - **Light**: no graphics card, about 8 GB of memory
   - **Standard**: integrated graphics or a small graphics card, about 16 GB of memory
   - **Performance**: a graphics card with 6–8 GB of memory
   - **Power**: a graphics card with 12 GB of memory or more

   You'll also see **setup tips for your computer**, for example a link to update your graphics driver.
3. **Your model.** Bayan suggests the model from the Qwen3 family that best fits your device class, plus **ALLaM**, an Arabic-first alternative. Click **Download** on the one you want. You can also:
   - get the **document helper** for smarter chats with long PDFs
   - **browse the full catalogue**
   - **import a GGUF file** you already have
4. **Ready.** Bayan prepares the model. Then click **Start chatting**.

> You can run the setup guide again any time from **Settings → About**.

---

## 3. Setting up your computer

Find the section that matches your machine. You only need to do this once.

### A. No graphics card (most office laptops)

- Bayan runs on your processor (CPU). That works, but it's slower, so pick a **small model**: *Qwen3 1.7B* (Light) or *Qwen3 4B* (Standard).
- Close heavy apps such as browsers with many tabs, or video calls, while chatting.
- Plug your laptop into power. On battery, Windows slows the processor down.

### B. NVIDIA graphics card (GeForce / RTX)

1. Open **My device**. Under *Acceleration* you'll see **NVIDIA CUDA** or **Vulkan**. Both use your graphics card.
2. If it says **Processor only (CPU)**, or the tips suggest it, update your driver:
   - Click **Get the latest driver** on the My device page, or open the *NVIDIA App* / *GeForce Experience*.
   - Install the latest **Game Ready** or **Studio** driver, then restart your computer.
3. Open Bayan and click **Check again** on My device.

> You do **not** need to install the CUDA Toolkit. Bayan includes everything it needs.

### C. AMD Radeon or Intel Arc graphics

- Bayan uses **Vulkan** on these cards.
- If Acceleration shows *Processor only*, update your driver: **AMD Software: Adrenalin Edition** for AMD, or **Intel Arc Control / Intel Driver & Support Assistant** for Intel. Then restart your computer and click **Check again**.

### D. Only 8 GB of memory

- Use *Qwen3 1.7B*. Larger models still work, but they'll be slow.
- In **Settings → Memory window**, choose **2,048** or **4,096** tokens. This saves memory.

### E. Low disk space

- Each model is 1–9 GB. Delete models you no longer use on **Models → Installed**.
- To put Bayan's data on another drive, open **Your data → Storage → Move…**.

---

## 4. Choosing a model

Open **Models** in the sidebar. There are four tabs:

- **Recommended**: hand-picked models, with the best one for your device at the top.
- **Search Hugging Face**: find any GGUF model. Open a result to see its files.
- **Installed**: everything on your computer, including imported files.
- **Bring your own**: step-by-step help for adding a GGUF file you already have (see below).

**Pick by what you want to do.** On the Recommended tab, the category buttons filter models by what they're especially good at. Every model can still chat about anything.

| Category | What it's for | Good picks |
|---|---|---|
| Everyday | Daily questions, ideas, explanations | Qwen3 1.7B / 4B / 8B |
| Arabic | The strongest Arabic understanding and writing | ALLaM 7B, Qwen3 8B |
| Programming | Writing, explaining and fixing code | Qwen2.5 Coder 1.5B / 7B |
| Excel & data | Formulas, VBA macros, cleaning and analysing tables | Qwen2.5 Coder, Qwen3 4B / 8B |
| Word & writing | Emails, reports, editing and summarising documents | Gemma 3 4B, ALLaM 7B, Qwen3 |
| Reasoning & math | Step-by-step math, logic and planning | DeepSeek R1 8B, Qwen3 with *Think deeper* |

**The recommended models**

| Model | Size | Best for | Device class |
|---|---|---|---|
| Qwen3 1.7B | 1.1 GB | Fast everyday help, any computer | Light |
| Qwen2.5 Coder 1.5B | 1.0 GB | Small programming and Excel-formula helper | Light |
| Qwen3 4B | 2.5 GB | Best balance for most laptops | Standard |
| Gemma 3 4B | 2.5 GB | Natural writing: emails, reports, Word | Standard |
| ALLaM 7B | 4.3 GB | Arabic writing and cultural knowledge | Standard+ |
| Qwen2.5 Coder 7B | 4.7 GB | Programming, VBA macros, data scripts | Performance |
| Qwen3 8B | 5.0 GB | High quality, documents and reasoning | Performance |
| DeepSeek R1 8B | 5.0 GB | Math and logic, thinks step by step | Performance |
| Qwen3 14B | 9.0 GB | The most capable | Power |

**Fit badges** tell you how a model will run on *your* device:

- 🟢 **Runs great**: fits entirely in your graphics memory, or is small enough for your processor
- 🔵 **Runs well**: partly uses system memory, still comfortable
- 🟡 **Will be slow**: works, but expect slow replies
- 🔴 **Too big**: likely won't load

**Quantization.** When you search Hugging Face, each model comes in several files such as `Q4_K_M` and `Q8_0`. Lower numbers mean smaller, faster files with slightly lower quality. **`Q4_K_M` is the best choice for most people.**

Downloads can be **paused and resumed**, even after you restart Bayan.

### Bringing your own GGUF model

Bayan runs any chat model in the **GGUF** format, the standard file format of llama.cpp. The same steps are in the app under **Models → Bring your own**.

1. **Get a GGUF file.** Download a `.gguf` file from [Hugging Face](https://huggingface.co) (search for the model name plus "GGUF"), or use one you already have, for example from LM Studio or a colleague.
2. **Pick the right size.** `Q4_K_M` is the best balance. As a rule of thumb, the file should be smaller than your graphics memory, or under a third of your RAM if you have no graphics card.
3. **Import it.** Open **Models** and click **Import GGUF file**, then select the file. Bayan uses the file **where it is** and doesn't copy it, so don't move or delete it.
4. **Use it.** The model appears under **Installed**. Click **Use**, or pick it from the model menu at the top of any chat.

Good to know:

- Choose **Instruct** or **Chat** versions. Base models don't follow instructions well.
- Only **single-file** GGUF models work. Multi-part files (`…-00001-of-00002.gguf`) and vision add-ons (`mmproj`) aren't supported yet.
- Files whose name contains `embed`, `bge` or `e5` are treated as document helpers, not chat models.
- Removing an imported model from Bayan **never deletes your file**.

---

## 5. Chatting

- Press **Enter** to send and **Shift + Enter** for a new line.
- Bayan replies in the language you write in. Mixed Arabic and English text displays correctly.
- **Mode** (at the top of a chat) changes how Bayan behaves: *Assistant*, *Translator AR ↔ EN*, *Writing editor* or *Summarizer*.
- **Think deeper** (the 🧠 button) lets models that support it reason before answering. Answers are more careful but slower. Click **Reasoning** above an answer to see its steps.
- **Temporary chat** (the 👻 button next to *New chat*) is never saved to disk and disappears when you close Bayan.
- Use **⋯** at the top of a chat to **export** it as Markdown or JSON, or to delete it.
- Use the model menu at the top of a chat to switch models at any time.
- **Text size:** use the **− 100% +** buttons at the top of the window, or press **Ctrl +**, **Ctrl −** and **Ctrl 0** (reset). It applies to chats, this guide and every other page. You can also set it in **Settings**.

---

## 6. Chatting with documents

Click **📎** in the message box, or **drag files onto the chat**.

- **Supported files:** PDF, Word (.docx), Excel (.xlsx), .csv, .txt and .md
- **Spreadsheets:** every sheet is read with its header row, so you can ask things like "Which region had the highest sales?" or "Write a formula to total column D". Old `.xls` files aren't supported. Save them as `.xlsx` first.
- **How it works:** Bayan reads the text on your computer and splits it into parts.
  - **Full text:** a short document is given to the model in full.
  - **Smart search:** for long documents, when the *document helper* is installed, Bayan finds the passages whose *meaning* matches your question, in Arabic or English.
  - **Keyword search:** without the helper, Bayan matches words. It understands Arabic variations, for example `الكتاب` matches `كتاب`.
- **Citations:** answers point to their sources as **[1]**, **[2]**, and so on. Click one to read the original passage.
- Documents belong to the chat they were attached to. Deleting the chat deletes them too.

**Limitations**

- Scanned PDFs (pictures of pages) contain no text and aren't supported yet.
- Many Arabic PDFs store letters in visual (reversed) order. Bayan repairs this automatically, but if text from an unusual PDF still looks jumbled, export the document as Word or text and attach that instead.

---

## 7. Your data

Everything Bayan keeps lives in **one folder**. Open it from **Your data → Open folder**.

```
Bayan Data/
├── settings.json          your preferences
├── device.json            the last device check
├── network-log.json       every connection Bayan made
├── conversations/         one JSON file per chat
├── documents/             extracted text of attached documents
└── models/                downloaded GGUF models
```

- **Back up:** *Export backup* saves all chats, documents and settings into one file. *Import backup* restores it, on this computer or another.
- **Move:** *Move…* relocates the whole folder, for example to a larger drive.
- **Network activity:** a full list of every request, with its time, purpose, address and size. You'll only ever see `huggingface.co` and its download servers.
- **Offline mode:** blocks all internet access. Chatting keeps working.
- **Delete everything:** permanently removes all chats, documents, settings and logs. You can choose to keep your downloaded models.

Your Hugging Face token (if you add one) is encrypted with Windows' built-in protection and only ever sent to huggingface.co.

---

## 8. Settings

| Setting | What it does |
|---|---|
| Language | Arabic or English interface |
| Text size | Makes text larger or smaller in chats and on every page (also Ctrl + / Ctrl −) |
| Creativity | Low = focused and factual, high = varied and creative (default 0.7) |
| Memory window | How much text the model sees at once. *Automatic* uses up to 8,192 tokens. |
| Use graphics card | Turn off to force processor-only mode |
| Think deeper by default | Turns reasoning on for every message |
| Default instructions | The system prompt used in *Assistant* mode |
| Hugging Face token | Only for gated models that need permission |

---

## 9. Troubleshooting

| Problem | Solution |
|---|---|
| Replies are very slow | Choose a smaller model, close other apps, plug in your laptop, and check **My device** that your graphics card is used. |
| "Model failed to load" | The model is too big. Pick one marked *Runs great* or *Runs well*, or lower the **Memory window**. |
| Acceleration shows *Processor only* but I have a graphics card | Update your graphics driver (section 3), restart, then click **Check again**. |
| Download fails | Check your internet connection and that **Offline mode** is off, then click **Retry**. Downloads resume where they stopped. |
| "Needs access" / gated model | Open the model's page on huggingface.co, accept its license, create an access token, and paste it in **Settings**. |
| A document shows "Could not read" | It may be a scanned PDF or a protected file. Try a .docx or .txt version. |
| Arabic text from a PDF still looks jumbled | Bayan repairs most Arabic PDFs, but some use unusual encodings. Export the document to Word or text and attach that instead. |

---

## 10. Frequently asked questions

**Does Bayan send my conversations anywhere?** No. Chats and documents are processed and stored only on your computer.

**Do I need the internet?** Only to download models. After that, Bayan works fully offline.

**Is Bayan free?** Yes. The models in the catalogue are open-source (Apache-2.0 or MIT).

**Can I use my own models?** Yes. Any chat model in GGUF format works. See *Bringing your own GGUF model* in section 4.

---

Bayan is made by [Azrieet](https://azrieet.tv).
