//! PuthiBook Bengali additions: bundled Bengali/English OCR data and Bangla/Bijoy font
//! compatibility helpers.

#![deny(clippy::unwrap_used, clippy::expect_used, clippy::panic, clippy::unimplemented, clippy::todo, clippy::unreachable)]

pub mod bijoy;
pub mod bijoy_convert;
mod bijoy_tables;

#[cfg(not(target_arch = "wasm32"))]
mod ocr;

#[cfg(not(target_arch = "wasm32"))]
pub use ocr::{BUNDLED_LANGUAGES, BanglaOcr, BundledLanguage, StagedTessdata, stage_tessdata};
