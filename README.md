# PuthiBook

> **Read. Create. Organize.**

A secure, lightweight Electron PDF reader application with modern Bengali-inspired branding.

![PuthiBook](assets/brand/puthibook/puthibook-wordmark-horizontal-light.svg)

---

## 📖 Overview

PuthiBook is a desktop PDF viewer built with Electron, React, and pdfjs-dist. It features a clean, Adobe Reader-inspired interface with secure IPC architecture, Bengali cultural branding, and essential PDF viewing tools.

**Project Name:** PuthiBook (পুথি = "book/manuscript" in Bengali + Book)

**Tagline:** "Read. Create. Organize."

---

## ✨ Features

| Feature | Description |
|---------|-------------|
| 🔒 **Secure IPC** | ContextBridge API with contextIsolation + nodeIntegration: false |
| 📄 **PDF Viewing** | Render PDFs using pdfjs-dist v4 |
| 🔍 **Zoom Controls** | Zoom in/out, fit to width |
| 🔄 **Rotate Pages** | Rotate left/right (90° increments) |
| ⬇️ **Download** | Save rendered pages as images |
| 🖨️ **Print** | Print PDF documents |
| 🎨 **Modern UI** | Navy/Blue/Orange brand palette, sidebar navigation |
| 🪟 **Windows Installer** | NSIS installer with desktop & start menu shortcuts |

---

## 🎨 Brand assets

| Asset | File | Used for |
|-------|------|----------|
| Wordmark (horizontal, light) | `assets/brand/puthibook/puthibook-wordmark-horizontal-light.svg` | README hero, light surfaces |
| Wordmark (horizontal, dark) | `assets/brand/puthibook/puthibook-wordmark-horizontal-dark.svg` | dark surfaces |
| Wordmark (vertical, light) | `assets/brand/puthibook/puthibook-wordmark-vertical-light.svg` | stacked lockups |
| Wordmark (vertical, dark) | `assets/brand/puthibook/puthibook-wordmark-vertical-dark.svg` | stacked lockups, dark |
| App mark | `assets/brand/puthibook/puthibook-mark.svg` | square placements, favicon, empty state |
| Windows icon | `assets/brand/puthibook/puthibook.ico` | app, installer, shortcuts |
| UI icons | `#pf-icon-sprite` in `src/index.html` | toolbar, sidebar, menus, editor tools |

<p align="center"><img src="assets/brand/puthibook/puthibook-wordmark-horizontal-light.svg" alt="PuthiBook logo" width="440" /></p>

---

## 🛠️ Tech Stack

| Component | Version |
|-----------|---------|
| Electron | ^30.5.1 |
| React | ^18.2.0 |
| pdfjs-dist | ^4.0.378 |
| Electron Forge | 5.2.4 |
| ESLint | ^8.57.0 |
| Jest | ^29.7.0 |

---

## 🚀 Installation & Usage

### Development

```bash
# Clone the repository
git clone https://github.com/habibbrox2/puthibook.git
cd puthibook

# Install dependencies
npm install

# Start development mode
npm start
```

### Production Build (Windows)

```bash
# Build the NSIS installer
npm run dist

# Output: installer/PuthiBook-Setup-<version>.exe (latest release: 1.4.0)
```

### Portable Build

```bash
# Build portable directory
npm run make

# Output: dist/PuthiBook-win32-x64/PuthiBook.exe
```

---

## 🏗️ Project Structure

```text
PuthiBook/                      # Desktop workspace (monorepo-style layout)
├── src/                        # Electron desktop app (main/preload/renderer/UI)
├── assets/                     # Desktop branding/fonts/OCR/sample assets
├── build/                      # Desktop packaging includes (NSIS)
├── scripts/                    # Desktop verification/build helper scripts
├── tests/                      # Desktop Jest tests
├── docs/                       # Desktop docs/audits/reports/roadmap
├── .github/workflows/          # Desktop + Android CI and unified production release
├── puthiflow-android/          # Android subproject (nested Git repo; Rust/Gradle)
│   ├── android/                # Android app
│   ├── crates/                 # Rust engine crates
│   └── .github/workflows/      # Legacy Android-only workflow (not active in this monorepo)
├── package.json
└── README.md
```

### Repository boundary
- **Single repository policy:** Windows desktop app and Android app are parts of the same PuthiBook project and should live in one Git repository.
- `puthiflow-android/` is a subproject (Rust/Gradle), not a separate repo.
- Desktop (Electron) and Android have separate build/test CI workflows. Production releases are unified in `.github/workflows/production-release.yml` (manual `workflow_dispatch` from `main`), which builds Windows and Android release jobs in parallel and publishes both asset sets to the same release; versioning and source control are managed together.

## 🔒 Security

PuthiBook follows Electron security best practices:

- ✅ `contextIsolation: true` — Prevents renderer access to Node.js APIs
- ✅ `nodeIntegration: false` — Disables Node.js in renderer process
- ✅ `contextBridge.exposeInMainWorld` — Secure API exposure only
- ✅ IPC channel validation — Input sanitization on all messages
- ✅ File dialog handled in main process only

---

## 🧪 Testing

```bash
# Run all tests
npm test

# Run linter
npm run lint -- --fix
```

---

## 🤝 Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

---

## 📄 License

MIT License — see [LICENSE](LICENSE)

---

## 📊 Roadmap

- [x] Secure IPC architecture
- [x] PDF viewing with pdfjs-dist
- [x] Windows installer (NSIS)
- [ ] Page navigation thumbnails
- [ ] Dark mode / Night mode
- [ ] PDF annotations & highlights
- [ ] Multiple tab support
- [ ] macOS & Linux builds

---

**Made with ❤️ by PuthiBook**
