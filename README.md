<p align="center">
  <img src="docs/hero.svg" alt="PDF Builder Pro, a Chrome extension: an AI chat with a math formula, a code block and a table is open; the extension popup ticks Fix Math Equations, Include Code Blocks, Clean Mode and 2 Columns; Download builds a compact PDF with You and Ai speaker labels, the math as a crisp screenshot, the code split cleanly and two columns, turning six pages into two, saved to Downloads" width="100%">
</p>

<div align="center">

[![Chrome Extension](https://img.shields.io/badge/Chrome-Extension-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)](https://developer.chrome.com/docs/extensions/)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-1A73E8?style=for-the-badge)](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3)
[![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)](https://developer.mozilla.org/en-US/docs/Web/JavaScript)
[![jsPDF](https://img.shields.io/badge/jsPDF-111111?style=for-the-badge)](https://github.com/parallax/jsPDF)
[![License: MIT](https://img.shields.io/badge/License-MIT-green?style=for-the-badge)](LICENSE)

**PDF Builder Pro: a Chrome extension that turns any web page — especially AI chats, with their math, code and tables — into a clean, compact PDF. Print smart, save paper.**

<a href="#-installation-guide"><img src="docs/get-started.svg" alt="Install PDF Builder Pro in Chrome" width="266"></a>

[📥 Install](#-installation-guide) • [✨ Features](#-features) • [🐛 Report Bug](https://github.com/atanucsejgec/pdf-builder-pro/issues/new) • [💡 Request Feature](https://github.com/atanucsejgec/pdf-builder-pro/issues/new)

</div>

---

## 🎯 Print Smart, Save Hard

**Less pages = less cost.** 💸

Standard print dialogs waste paper on huge margins, ads and broken layouts. PDF Builder Pro compacts web content — it strips the fluff and reformats the text to fit more onto fewer sheets, saving ink and paper while actually *improving* readability.

Most converters break when they hit complex elements: they mangle math formulas, chop code blocks in half and bake in the ads. PDF Builder Pro is different — it uses a **native screenshot engine** (`captureVisibleTab`) that takes high-resolution pictures of specific DOM elements (MathJax equations, chemistry formulas, complex tables) and embeds them in the PDF. **If you can see it on screen, it looks perfect in the PDF.**

---

## ✨ Features

### 🧩 Keeps the parts that usually break

<p align="center"><img src="docs/keeps.svg" alt="MathJax and KaTeX formulas captured as crisp high-DPI images, code blocks that keep their monospace font and split cleanly across pages, tables snapshotted so merged cells and colours are preserved, and a Dark Mode Magic Eraser that removes dark backgrounds and recolours text to black" width="100%"></p>

### 🎛️ One popup, every option

<p align="center"><img src="docs/options.svg" alt="The extension popup: export as PDF or Word, Fix Math, Clean Mode, one or two columns, Capture Tables as Image, font, paper and margins, and You / Ai speaker labels for AI chats" width="100%"></p>

### 🧰 In detail

| Feature | What it does |
|---|---|
| 🧮 **Native Math & Chemistry** | Detects MathJax / KaTeX / chemistry formulas, takes a high-DPI screenshot and erases the background so they fit the page |
| 💻 **Smart Code Blocks** | Keeps the monospace font; splits a long block cleanly across pages (no blank gaps) |
| 🌓 **Dark Mode "Magic Eraser"** | Analyses screenshots of tables and formulas, removes dark pixels and recolours text to black for clean white-paper printing |
| 🤖 **Optimized for AI Chats** | Auto-detects the chat title for the filename, adds **You:** / **Ai:** speaker labels, removes UI clutter (thumbs-up, copy, listen) |
| 📸 **Visual Captures** | Include standard web images; optionally snapshot complex tables as images to preserve merged cells and colours |
| 🗜️ **Compact layouts** | One or two columns, adjustable font, line height, paper size (A4 / Letter / Legal) and margins — fit more on fewer pages |
| 📄 **PDF or Word** | Export as a PDF document or a Word (`.doc`) file |

#### 🧮 Math stays sharp

![Math Feature](screenshots/feature-math.png)

#### 💻 Code stays readable

![Code Feature](screenshots/feature-code.png)

---

## 📥 Installation Guide

This is an open-source developer tool — load it unpacked into Chrome, Edge or Brave.

### 1. Download the code

```bash
git clone https://github.com/atanucsejgec/pdf-builder-pro.git
```

Or download the ZIP and extract it to a folder.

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

---

## 🚀 How to Use

1. Open the page you want to save — an AI chat, an article, a docs page
2. Click the **PDF Builder Pro** icon
3. Tick what to keep: **Fix Math**, **Include Code Blocks**, **Capture Tables as Image**, **Clean Mode**
4. Choose the layout: **1 or 2 columns**, font, paper size and margins
5. (Optional) Select some text first and tick **Only Selected Text**
6. Click **Download** — your compact PDF (or `.doc`) is saved

> 💡 **Tip:** for AI chats, Clean Mode + 2 Columns gives the biggest page savings.

---

## 🛠️ Tech Stack

<div align="center">

[![My Skills](https://skillicons.dev/icons?i=js,html,css&theme=dark)](https://skillicons.dev)

</div>

| Part | What |
|---|---|
| JavaScript (ES6 modules) | Clean, modular architecture (`scanner.js`, `pdf-generator.js`, `doc-generator.js`) |
| Chrome Extensions API (MV3) | `captureVisibleTab` for the native screenshot engine; `activeTab`, `scripting`, `storage` |
| [jsPDF](https://github.com/parallax/jsPDF) | Generates the final PDF document |

---

## 📁 Project Structure

```text
pdf-builder-pro/
├── text-to-pdf-extension/
│   ├── manifest.json        # MV3 manifest
│   ├── popup.html / popup.js # the options popup
│   ├── scanner.js           # DOM scan + native screenshot engine
│   ├── pdf-generator.js      # builds the PDF (jsPDF)
│   ├── doc-generator.js      # builds the Word (.doc) export
│   └── jspdf.min.js          # bundled jsPDF
├── screenshots/              # README screenshots
├── docs/                     # README pictures (animated SVG)
└── README.md
```

---

## ❓ FAQ

**Does it work on ChatGPT / Claude / Gemini?**
It auto-detects chat structures and adds You: / Ai: labels. If a particular site isn't recognised, Clean Mode + selection still captures it — and PRs to add a site are welcome.

**Why screenshot math and tables instead of extracting them?**
Text extraction mangles formulas and merged cells. A high-DPI screenshot is pixel-perfect, and the Magic Eraser makes it print cleanly on white.

**Does it upload my page anywhere?**
No. Everything runs locally in your browser — the extension only needs `activeTab`, `scripting` and `storage`.

**PDF or Word?**
Pick either in the popup's Export dropdown.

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

Released under the [MIT License](LICENSE).

---

## 🙏 Acknowledgements

* [jsPDF](https://github.com/parallax/jsPDF), for PDF generation
* The Chrome Extensions team, for the `captureVisibleTab` API

---

<div align="center">

⭐ If this saves you paper, please star the repository! ⭐

[📥 Install](#-installation-guide) • [🐛 Report Bug](https://github.com/atanucsejgec/pdf-builder-pro/issues/new)

</div>

<p align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&color=0:4285F4,100:E5534B&height=120&section=footer&animation=fadeIn" width="100%"/>
</p>
