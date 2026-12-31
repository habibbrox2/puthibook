# PuthiBook

> **Read. Create. Organize.**

A secure, lightweight native PDF workspace for Windows and Android, with modern Bengali-inspired branding.

![PuthiBook](assets/brand/puthibook/puthibook-wordmark-horizontal-light.svg)

---

## 📖 Overview

PuthiBook's Windows desktop app is a **native Rust/egui application** (`apps/puthibook` + `crates/`). The retired Node.js + Electron desktop app was removed in the 2.0 release; see the [v2.0.0 release notes](https://github.com/habibbrox2/puthibook/releases) for the manual uninstall notice when upgrading from 1.4.x.

PuthiBook uses a **hybrid architecture**: one project targeting both **Windows** (native Rust/egui) and **Android** (Kotlin/Compose UI with a Rust PDF engine) in [`android/`](android/). Both platforms share branding, docs, and a unified release workflow.

**Project Name:** PuthiBook (পুথি = "book/manuscript" in Bengali + Book)

**Tagline:** "Read. Create. Organize."

---

## ✨ Features

| Feature | Description |
|---------|-------------|
| 🧩 **Native Rust/egui UI** | Fast, self-contained Windows executable (`puthibook.exe`) with no Node.js or Chromium runtime |
| 📄 **PDF viewing & editing** | Rust PDF engine crates under `crates/` (render, edit, organize, redact, sign, OCR) |
| 🇧🇩 **Bengali / Bijoy support** | Bengali OCR and legacy Bijoy-to-Unicode conversion/shaping (`crates/puthibook-bangla`) |
| 🪟 **Windows installer** | Native NSIS setup (`PuthiBook-Setup-<version>.exe`) + portable ZIP |
| 🤖 **Android App** | Kotlin/Compose UI with a Rust PDF engine, in [`android/`](android/) |

---

## 🎨 Brand assets

| Asset | File | Used for |
|-------|------|----------|
| Wordmark (horizontal, light) | `assets/brand/puthibook/puthibook-wordmark-horizontal-light.svg` | README hero, light surfaces |
| Wordmark (horizontal, dark) | `assets/brand/puthibook/puthibook-wordmark-horizontal-dark.svg` | dark surfaces |
| Wordmark (vertical, light) | `assets/brand/puthibook/puthibook-wordmark-vertical-light.svg` | stacked lockups |
| Wordmark (vertical, dark) | `assets/brand/puthibook/puthibook-wordmark-vertical-dark.svg` | stacked lockups, dark |
| App mark | `assets/brand/puthibook/puthibook-mark.svg` | square placements, favicon |
| Windows icon | `assets/brand/puthibook/puthibook.ico` | app, installer, shortcuts |

<p align="center"><img src="assets/brand/puthibook/puthibook-wordmark-horizontal-light.svg" alt="PuthiBook logo" width="440" /></p>

---

## 🛠️ Tech Stack

| Component | Technology |
|-----------|------------|
| Windows desktop | Rust 2024 + egui (`apps/puthibook`, `crates/`) |
| Windows installer | NSIS (`packaging/windows/puthibook-installer.nsi`), signed with `packaging/windows/sign.ps1` |
| Android UI | Kotlin + Jetpack Compose |
| Android engine | Rust (`android/crates/`) |

---

## 🚀 Installation & Usage

### Development (Windows)

```bash
git clone https://github.com/habibbrox2/puthibook.git
cd puthibook
cargo check --locked --workspace --exclude xtask
cargo run --locked -p puthibook
```

### Production Build (Windows)

```bash
# Build the native executable (MSVC target, static CRT)
cargo build --release --locked -p puthibook --target x86_64-pc-windows-msvc

# Build the NSIS setup (requires makensis)
makensis /DVERSION=2.0.0 /DPUTHIBOOK_EXE=target\x86_64-pc-windows-msvc\release\puthibook.exe^
  /DOUTFILE=PuthiBook-Setup-2.0.0.exe packaging\windows\puthibook-installer.nsi
```

Official releases are built and published by `.github/workflows/production-release.yml` (manual `workflow_dispatch` from `main` with the `confirm_protections` gate). Assets include `PuthiBook-Setup-<version>.exe`, `puthibook-<version>-windows-x64-portable.zip`, Android APKs, and `SHA256SUMS.txt`.

**Upgrading from 1.4.x (Electron):** uninstall the old PuthiBook from Windows Settings → Apps before installing 2.x. The Electron installer and its `latest.yml` update feed are no longer published.

---

## 🏗️ Project Structure

```text
PuthiBook/                      # One project: native Windows desktop + Android
├── apps/puthibook/             # Native Rust/egui Windows app shell
├── crates/                     # Rust PDF engine, UI, Bengali/Bijoy, OCR, redaction
├── packaging/windows/          # NSIS setup, signing and packaging scripts
├── scripts/                    # Release version and smoke test helpers
├── assets/                     # Branding/fonts/OCR/sample assets
├── docs/                       # Docs/audits/reports/roadmap
├── .github/workflows/          # Rust CI and unified production release
├── android/                    # Android app (Kotlin/Compose + Rust engine)
│   ├── android/                # Gradle/Compose application
│   └── crates/                 # Rust engine crates
├── Cargo.toml / Cargo.lock
└── README.md
```

### Repository boundary
- **Single repository policy:** Windows desktop app and Android app are parts of the same PuthiBook project and live in one Git repository.
- `android/` is the Android half of the project (Rust/Gradle), not a separate repository.
- Windows and Android have separate build/test CI jobs. Production releases are unified in `.github/workflows/production-release.yml`, which builds Windows and Android release jobs in parallel and publishes both asset sets to the same release; versioning and source control are managed together via `Cargo.toml`, `Cargo.lock`, and `android/android/gradle.properties`.

## 🔒 Security

- Native Rust executable with Authenticode signing support (`packaging/windows/sign.ps1`, SHA-256 + HTTPS timestamp).
- SHA-pinned GitHub Actions in CI and release workflows.
- Release rulesets protect `release/v*` branches from force pushes and `v*` tags from updates/deletions.
- Redaction applies real destructive content removal with independent verification (`crates/redact`).

---

## 🧪 Testing

```bash
cargo check --locked --workspace --exclude xtask
cargo test --locked -p puthibook-bangla
cargo test --locked -p pdfcraft-redact --lib -- redaction
cargo test --locked -p pdfcraft-engine --lib
```

CI also builds the native Windows NSIS setup and runs `scripts/rust-installer-smoke.ps1` on a Windows runner.

---

## 🤝 Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

---

## 📄 License

MIT License — see [LICENSE](LICENSE)

---

**Made with ❤️ by PuthiBook**
