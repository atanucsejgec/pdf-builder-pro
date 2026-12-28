<p align="center">
  <img src="docs/hero.svg" alt="PDF Builder Pro, a Chrome extension: an AI chat with a math formula, a code block and a table is open; the extension popup ticks Formulas, Code blocks, Clean mode and 2 columns; Download builds a compact PDF with You and Ai speaker labels, the math as a crisp screenshot, the code split cleanly and two columns, turning six pages into two, saved to Downloads" width="100%">
</p>

<div align="center">

[![Latest release](https://img.shields.io/github/v/release/atanucsejgec/pdf-builder-pro?style=for-the-badge&label=PDF%20Builder%20Pro&color=16513f)](https://github.com/atanucsejgec/pdf-builder-pro/releases/latest)
[![Chrome Extension](https://img.shields.io/badge/Chrome-Extension-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)](https://developer.chrome.com/docs/extensions/)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-1A73E8?style=for-the-badge)](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3)
[![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)](https://developer.mozilla.org/en-US/docs/Web/JavaScript)
[![jsPDF](https://img.shields.io/badge/jsPDF-111111?style=for-the-badge)](https://github.com/parallax/jsPDF)
[![License: MIT](https://img.shields.io/badge/License-MIT-green?style=for-the-badge)](LICENSE)

**PDF Builder Pro: a Chrome extension that turns any web page — especially AI chats, with their math, code and tables — into a clean, compact PDF. Print smart, save paper.**

<a href="https://github.com/atanucsejgec/pdf-builder-pro/releases/latest"><img src="docs/download.svg" alt="Download the PDF Builder Pro extension for Chrome" width="266"></a>

[⬇️ Download Extension](https://github.com/atanucsejgec/pdf-builder-pro/releases/latest) • [📥 Install steps](#-installation-guide) • [✨ Features](#-features) • [🐛 Report Bug](https://github.com/atanucsejgec/pdf-builder-pro/issues/new) • [💡 Request Feature](https://github.com/atanucsejgec/pdf-builder-pro/issues/new)

</div>

---

## 🎯 Print Smart, Save Hard

**Less pages = less cost.** 💸

Standard print dialogs waste paper on huge margins, ads and broken layouts. PDF Builder Pro compacts web content — it strips the fluff and reformats the text to fit more onto fewer sheets, saving ink and paper while actually *improving* readability.

Most converters break when they hit complex elements: they mangle math formulas, chop code blocks in half and bake in the ads. PDF Builder Pro is different — it uses a **native screenshot engine** (`captureVisibleTab`) that draws every formula large, black on white, photographs many of them at once and sets them on the text baseline in the PDF. **If you can see it on screen, it stays sharp on paper.**

---

## ✨ Features

### 🧩 Keeps the parts that usually break

<p align="center"><img src="docs/keeps.svg" alt="MathJax and KaTeX formulas captured as crisp high-DPI images, code blocks that keep their monospace font and split cleanly across pages, tables snapshotted so merged cells and colours are preserved, and a Dark Mode Magic Eraser that removes dark backgrounds and recolours text to black" width="100%"></p>

### 🎛️ One popup, every option

<p align="center"><img src="docs/options.svg" alt="The extension popup: export as PDF or Word, formulas, clean mode, one or two columns, tables as images, font, paper and margins, and You / Ai speaker labels for AI chats" width="100%"></p>

<p align="center"><img src="screenshots/demo-hero.png" width="384" alt="The PDF Builder Pro popup: a page drawn to scale on a green cutting mat, the options to keep with a count of each on the open page, page and text settings, and the Download PDF button"></p>

The page on the mat is a live preview, drawn to scale: columns, margins, paper, text size and colours change as you set them. The numbers show what the open page contains.

### 🧰 In detail

| Feature | What it does |
|---|---|
| 🧮 **Native Math & Chemistry** | Detects KaTeX, MathJax and MathML, captures formulas at about 300 DPI and lines them up with the text; coloured terms keep their colour |
| 💻 **Smart Code Blocks** | Keeps indentation, syntax colours and ASCII trees; wraps long lines at a space or bracket and splits a long block across pages |
| 🌏 **Every script** | Bengali, Hindi, Chinese, Arabic, emoji and symbols such as √ ≤ → are drawn with your browser's own fonts, so they look right on paper |
| 📋 **Real tables** | Merged cells, columns sized to their content, and the header row repeated on every page |
| 🌓 **Dark Mode "Magic Eraser"** | Removes the dark background from tables saved as images and recolours the text, for clean white-paper printing |
| 🤖 **Optimized for AI Chats** | Auto-detects the chat title for the filename, adds **You:** / **Ai:** speaker labels, removes UI clutter (thumbs-up, copy, listen) |
| 📸 **Visual Captures** | Include standard web images; optionally snapshot complex tables as images to preserve merged cells and colours |
| 🗜️ **Compact layouts** | One or two columns, adjustable font, line height, paper size (A4 / Letter / Legal) and margins — fit more on fewer pages |
| 📄 **PDF or Word** | A PDF with bookmarks and working links, or a real Word file (`.docx`) with headings, tables and pictures inside |

#### 🧮 Math stays sharp

![Math Feature](screenshots/feature-math.png)

#### 💻 Code stays readable

![Code Feature](screenshots/feature-code.png)

---

## 📥 Installation Guide

Works in Chrome, Edge and Brave (version 119 or newer). It is not in the Chrome Web Store yet, so you add it from a file. It takes about a minute.

### 1. Download and unzip

Download **[PDF-Builder-Pro.zip](https://github.com/atanucsejgec/pdf-builder-pro/releases/latest/download/PDF-Builder-Pro.zip)** and extract it. Keep the extracted folder: Chrome runs the extension from it.

### 2. Open the Extensions menu

Type `chrome://extensions` in the address bar.

### 3. Enable Developer Mode

Toggle **Developer mode** in the top-right corner.

<div align="center">
  <img src="screenshots/install-1.png" width="320" alt="Enable Developer Mode">
</div>

### 4. Load the extension

Click **Load unpacked** (top-left) and select the **`text-to-pdf-extension`** folder.

<div align="center">
  <img src="screenshots/install-2.png" width="320" alt="Load Unpacked">
</div>

**Done!** The extension icon appears in your toolbar — pin it for easy access. 📌

> Chrome may remind you that Developer mode is on. That is normal for an extension added from a file; you can keep it.

**Updating:** replace the folder with the new one, then press the reload arrow on the extension's card in `chrome://extensions`.

### Build from source

There is nothing to compile. Clone the repo and load the same `text-to-pdf-extension` folder:

```bash
git clone https://github.com/atanucsejgec/pdf-builder-pro.git
```

---

## 🚀 How to Use

1. Open the page you want to save — an AI chat, an article, a docs page
2. Click the **PDF Builder Pro** icon
3. Tick what to keep: **Formulas**, **Code blocks**, **Images**, **You / Ai labels**, **Clean mode**
4. Choose the layout: **1 or 2 columns**, font, paper size and margins
5. (Optional) Select some text first and tick **Selection only**
6. Click **Download PDF** (or **Download Word file**) and keep the popup open until it says "Saved"

> 💡 **Tip:** for AI chats, Clean mode + 2 columns gives the biggest page savings.

---

## 🛠️ Tech Stack

<div align="center">

[![My Skills](https://skillicons.dev/icons?i=js,html,css&theme=dark)](https://skillicons.dev)

</div>

| Part | What |
|---|---|
| JavaScript (ES6 modules) | Clean, modular architecture (`scanner.js`, `text-layout.js`, `pdf-generator.js`, `docx-generator.js`) |
| Chrome Extensions API (MV3) | `captureVisibleTab` for the native screenshot engine; `activeTab`, `scripting`, `storage` |
| [jsPDF](https://github.com/parallax/jsPDF) | Generates the final PDF document |

---

## 🏗️ Architecture

```mermaid
flowchart LR
    P[Popup: options and live preview] -->|injects| S[scanner.js reads the open page]
    S -->|formulas and images| C[captureVisibleTab]
    C --> S
    S -->|paragraphs, code, tables, pictures| B[blocks]
    B --> L[text-layout.js + pdf-generator.js]
    B --> W[docx-generator.js + zip.js]
    L --> F1[PDF]
    W --> F2[Word .docx]
```

Everything runs inside your browser. No page content is sent anywhere.

---

## 📁 Project Structure

```text
pdf-builder-pro/
├── text-to-pdf-extension/
│   ├── manifest.json         # MV3 manifest
│   ├── popup.html / .css / .js # the options popup
│   ├── sheet-preview.js      # the live page preview in the popup
│   ├── scanner.js            # reads the page, captures formulas and images
│   ├── blocks.js             # helpers shared by both writers
│   ├── text-layout.js        # line breaking and text measuring
│   ├── font-widths.js        # exact widths of the PDF standard fonts
│   ├── pdf-generator.js      # builds the PDF (jsPDF)
│   ├── docx-generator.js     # builds the Word (.docx) file
│   ├── zip.js                # packs the .docx
│   ├── jspdf.min.js          # bundled jsPDF
│   └── icons/
├── tests/                    # browser tests (Node + Chrome, nothing to install)
├── screenshots/              # README screenshots
├── docs/                     # README pictures (animated SVG)
└── README.md
```

---

## 🧪 Tests

```bash
node tests/run.mjs
```

Needs Node 22 and Google Chrome (set `CHROME` to another path if needed). The tests open sample pages in a separate, temporary Chrome profile, use the real popup and check the files it saves.

---

## ❓ FAQ

**Does it work on ChatGPT / Claude / Gemini?**
It auto-detects chat structures and adds You: / Ai: labels. If a particular site isn't recognised, Clean mode + Selection only still captures it — and PRs to add a site are welcome.

**Why screenshot math and tables instead of extracting them?**
Text extraction mangles formulas, so they are always captured as sharp pictures. Tables are rebuilt as real, selectable tables; tick **Tables as images** when you want one exactly as it looks on the page.

**Can I select and search the text in the PDF?**
Yes for Latin text. Bengali, Hindi, Chinese, Arabic, emoji and some symbols are drawn as pictures in the PDF, so they print perfectly but cannot be searched. The Word export keeps them as text.

**Does it upload my page anywhere?**
No. Everything runs locally in your browser — the extension only needs `activeTab`, `scripting` and `storage`.

**PDF or Word?**
Pick either at the top of the popup.

---

## 👨‍💻 Developer

<div align="center">

**Atanu Biswas**

[![GitHub](https://img.shields.io/badge/GitHub-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/atanucsejgec)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/atanu-biswas-58aa0b28b/)
[![Instagram](https://img.shields.io/badge/Instagram-E4405F?style=for-the-badge&logo=instagram&logoColor=white)](https://www.instagram.com/atanubiswas7450/)

</div>

---

## 👥 Contributors

<div align="center">

[![Contributors](https://contrib.rocks/image?repo=atanucsejgec/pdf-builder-pro)](https://github.com/atanucsejgec/pdf-builder-pro/graphs/contributors)

Contributions are welcome — fork the repo and open a Pull Request (adding support for a new AI chat site is a great first PR).

</div>

---

## 📄 License

Released under the [MIT License](LICENSE). The bundled [jsPDF](https://github.com/parallax/jsPDF) is also MIT licensed; its notices are kept in `jspdf.min.js`.

---

## 🙏 Acknowledgements

* [jsPDF](https://github.com/parallax/jsPDF), for PDF generation
* The Chrome Extensions team, for the `captureVisibleTab` API

---

<div align="center">

⭐ If this saves you paper, please star the repository! ⭐

[⬇️ Download Extension](https://github.com/atanucsejgec/pdf-builder-pro/releases/latest) • [🐛 Report Bug](https://github.com/atanucsejgec/pdf-builder-pro/issues/new)

</div>

<p align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&color=0:4285F4,100:E5534B&height=120&section=footer&animation=fadeIn" width="100%"/>
</p>
