//! Windows only: embed the app icon and version info (VERSIONINFO) into `puthibook.exe`, so it
//! shows in Explorer, the taskbar, the Start menu and Alt-Tab. A separate PDF document icon uses
//! resource ID 2; the installer references it as `puthibook.exe,-2`.
//!
//! The build channel comes from `PUTHIBOOK_BUILD_CHANNEL`: `nightly-v1` compiles a Nightly build
//! with its own version, `stable`/unset is the stable build, and anything else is refused rather
//! than silently producing a stable binary with a nightly name.
//!
//! On every other target the Windows resource step does nothing. A missing resource compiler is a
//! warning, so a cross-compile from macOS or Linux still links, unless `PUTHIBOOK_REQUIRE_WINRES=1`
//! turns it into an error (for release builds).

#[path = "src/build_channel.rs"]
mod build_channel;
#[path = "src/windows_manifest.rs"]
mod windows_manifest;

/// The in-box DLLs only printing uses (Windows.Data.Pdf draws the job, prntvpt reads the
/// driver's print capabilities). Trimmed Windows installations (NTLite) can lack them, and a
/// load-time import of a missing DLL stops the program before `main` (#2630). Delay-loaded, they
/// load on the first print; `pdfcraft_print::spool` checks they exist before calling in.
/// Same list in `crates/print/build.rs` and `crates/print/src/spool.rs`.
const DELAY_LOADED: [&str; 2] = ["windows.data.pdf.dll", "prntvpt.dll"];

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-changed=src/build_channel.rs");
    println!("cargo:rerun-if-changed=../../assets/brand/puthibook/puthibook.ico");
    println!("cargo:rerun-if-changed=src/windows_manifest.rs");
    println!("cargo:rerun-if-env-changed=PUTHIBOOK_REQUIRE_WINRES");
    println!("cargo:rerun-if-env-changed=PUTHIBOOK_BUILD_SHA");
    println!("cargo:rerun-if-env-changed=PUTHIBOOK_BUILD_CHANNEL");
    println!("cargo:rerun-if-env-changed=PUTHIBOOK_VERSION");
    println!("cargo:rustc-check-cfg=cfg(puthibook_nightly_v1)");
    let nightly = match std::env::var("PUTHIBOOK_BUILD_CHANNEL").as_deref() {
        Ok("nightly-v1") => {
            println!("cargo:rustc-cfg=puthibook_nightly_v1");
            true
        }
        // An empty value (an unset CI input) means the default stable build.
        Ok("stable" | "") | Err(std::env::VarError::NotPresent) => false,
        _ => {
            eprintln!("unsupported PUTHIBOOK_BUILD_CHANNEL (expected stable or nightly-v1)");
            std::process::exit(1);
        }
    };
    let built_version = if nightly {
        match std::env::var("PUTHIBOOK_VERSION") {
            Ok(version) if build_channel::is_nightly_version(&version) => version,
            _ => {
                eprintln!("nightly-v1 requires an explicit PUTHIBOOK_VERSION feed identity");
                std::process::exit(1);
            }
        }
    } else {
        std::env::var("CARGO_PKG_VERSION").unwrap_or_default()
    };
    println!("cargo:rustc-env=PUTHIBOOK_BUILT_VERSION={built_version}");

    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }
    if std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc") {
        for dll in DELAY_LOADED {
            println!("cargo:rustc-link-arg-bins=/DELAYLOAD:{dll}");
        }
        println!("cargo:rustc-link-arg-bins=delayimp.lib");
    }
    let mut res = winresource::WindowsResource::new();
    res.set_icon(build_channel::windows_icon_path(nightly))
        .set_manifest(windows_manifest::WINDOWS_MANIFEST)
        .set("ProductName", if nightly { "PuthiBook Nightly" } else { "PuthiBook" })
        .set("FileDescription", if nightly { "PuthiBook Nightly PDF workbench" } else { "PuthiBook PDF workbench" })
        .set("LegalCopyright", "Copyright (c) the PuthiBook contributors. MIT OR Apache-2.0.")
        .set("OriginalFilename", "puthibook.exe")
        .set("InternalName", "puthibook")
        // Always set ProductVersion for upgrade/installer detection.
        .set("ProductVersion", &built_version);
    if nightly {
        // The installer verifies the PE ProductVersion against the exact feed identity, not FileVersion.
        // The nightly channel shares the PuthiBook icon until a distinct nightly icon is designed.
    } else {
        // The document icon the installer registers for `.pdf` files (`puthibook.exe,-2`).
        res.set_icon_with_id("../../assets/brand/puthibook/puthibook.ico", "2");
    }
    if let Err(e) = res.compile() {
        if std::env::var_os("PUTHIBOOK_REQUIRE_WINRES").is_some() {
            println!("cargo::error=embedding Windows resources failed: {e}");
            return;
        }
        println!("cargo:warning=puthibook.exe built without icon/version resources: {e}");
    }
}
