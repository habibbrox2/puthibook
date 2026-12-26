//! Bundled Bengali/English Tesseract data and recognizer wiring for PuthiBook.

use std::io::Read as _;
use std::path::{Path, PathBuf};

use flate2::read::GzDecoder;
use pdfcraft_ocr::tesseract::TesseractCli;
use pdfcraft_ocr::{Line, OcrError, OcrImage, RecognizeOptions, Recognizer};
use sha2::{Digest as _, Sha256};

/// The compressed bundles are already in `assets/ocr`; these digests pin the
/// exact bytes compiled into the binary.
const BEN_GZIP_SHA256: &str = "1ec24638d8a6c8198ae1a06224661f59bb225498a741d017d17fef22695b9de6";
const BEN_TRAINEDDATA_SHA256: &str = "31163084c279aaebd376216f0c3d5c17ad4b5fee8db49dae79c20000b5de5964";
const ENG_GZIP_SHA256: &str = "5797349c96bc6770f89ffec72690d9ab459ab21e2a829d558e8f772d7f60854d";
const ENG_TRAINEDDATA_SHA256: &str = "7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2";

/// A capped decompression target (the bundled files are under 5 MB).
const MAX_TRAINEDDATA_BYTES: usize = 32 * 1024 * 1024;

/// One language pack compiled into PuthiBook's OCR recognizer.
#[derive(Clone, Copy, Debug)]
pub struct BundledLanguage {
    /// PuthiBook settings code (`bn`, `en`).
    pub code: &'static str,
    /// Tesseract tessdata pack name (`ben`, `eng`).
    pub tessdata_code: &'static str,
    /// English display name for the language picker.
    pub name: &'static str,
    /// The gzip-compressed `*.traineddata` asset.
    pub gzip: &'static [u8],
    /// SHA-256 of `gzip` (lower-case hex).
    pub gzip_sha256: &'static str,
    /// SHA-256 of the decompressed `*.traineddata` (lower-case hex).
    pub traineddata_sha256: &'static str,
    /// Size of the decompressed `*.traineddata` in bytes.
    pub decompressed_len: usize,
}

/// The Bengali and English packs bundled with PuthiBook.
pub const BUNDLED_LANGUAGES: &[BundledLanguage] = &[
    BundledLanguage {
        code: "bn",
        tessdata_code: "ben",
        name: "Bengali",
        gzip: include_bytes!("../../../assets/ocr/ben.traineddata.gz"),
        gzip_sha256: BEN_GZIP_SHA256,
        traineddata_sha256: BEN_TRAINEDDATA_SHA256,
        decompressed_len: 855_841,
    },
    BundledLanguage {
        code: "en",
        tessdata_code: "eng",
        name: "English",
        gzip: include_bytes!("../../../assets/ocr/eng.traineddata.gz"),
        gzip_sha256: ENG_GZIP_SHA256,
        traineddata_sha256: ENG_TRAINEDDATA_SHA256,
        decompressed_len: 4_113_088,
    },
];

fn load_error(reason: impl Into<String>) -> OcrError {
    OcrError::Load("bundled OCR language data".into(), reason.into())
}

fn digest_hex(bytes: &[u8]) -> String {
    use std::fmt::Write as _;

    let digest = Sha256::digest(bytes);
    let mut out = String::with_capacity(64);
    for byte in digest {
        let _ = write!(out, "{byte:02x}");
    }
    out
}

/// A private temporary tessdata folder staged from [`BUNDLED_LANGUAGES`]. The
/// folder is removed when this value is dropped.
pub struct StagedTessdata {
    dir: tempfile::TempDir,
}

impl StagedTessdata {
    /// The staged tessdata directory to pass as `--tessdata-dir`.
    #[must_use]
    pub fn path(&self) -> &Path {
        self.dir.path()
    }

    /// Whether `tessdata_code` (`ben`, `eng`, …) was staged as `<code>.traineddata`.
    #[must_use]
    pub fn has_pack(&self, tessdata_code: &str) -> bool {
        let well_formed = !tessdata_code.is_empty() && tessdata_code.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_');
        well_formed && self.dir.path().join(format!("{tessdata_code}.traineddata")).is_file()
    }
}

/// Decompress, verify, and stage the bundled `ben`/`eng` packs and the `tsv`
/// config into a fresh temporary tessdata folder.
///
/// # Errors
///
/// [`OcrError::Load`] when the temporary folder cannot be created, a bundled
/// digest fails, or a staged file cannot be written.
pub fn stage_tessdata() -> Result<StagedTessdata, OcrError> {
    let dir = tempfile::tempdir().map_err(|e| load_error(format!("creating the temporary tessdata folder failed: {e}")))?;
    let configs = dir.path().join("configs");
    std::fs::create_dir_all(&configs).map_err(|e| load_error(format!("creating {} failed: {e}", configs.display())))?;
    std::fs::write(configs.join("tsv"), b"tessedit_create_tsv 1\n").map_err(|e| load_error(format!("writing the staged tsv config failed: {e}")))?;

    for pack in BUNDLED_LANGUAGES {
        let compressed_digest = digest_hex(pack.gzip);
        if compressed_digest != pack.gzip_sha256 {
            return Err(load_error(format!("bundled {} pack SHA-256 is {compressed_digest}, expected {}", pack.tessdata_code, pack.gzip_sha256)));
        }
        let mut decoded = Vec::with_capacity(pack.decompressed_len.min(MAX_TRAINEDDATA_BYTES));
        let mut decoder = GzDecoder::new(pack.gzip).take((MAX_TRAINEDDATA_BYTES as u64).saturating_add(1));
        decoder.read_to_end(&mut decoded).map_err(|e| load_error(format!("decompressing the bundled {} pack failed: {e}", pack.tessdata_code)))?;
        if decoded.len() > MAX_TRAINEDDATA_BYTES {
            return Err(load_error(format!("bundled {} pack expands past the {MAX_TRAINEDDATA_BYTES}-byte cap", pack.tessdata_code)));
        }
        let decoded_digest = digest_hex(&decoded);
        if decoded.len() != pack.decompressed_len || decoded_digest != pack.traineddata_sha256 {
            return Err(load_error(format!(
                "bundled {} pack decompressed to {} bytes with SHA-256 {decoded_digest}, expected {} bytes with {}",
                pack.tessdata_code,
                decoded.len(),
                pack.decompressed_len,
                pack.traineddata_sha256
            )));
        }
        let path = dir.path().join(format!("{}.traineddata", pack.tessdata_code));
        std::fs::write(&path, &decoded).map_err(|e| load_error(format!("writing {} failed: {e}", path.display())))?;
    }
    Ok(StagedTessdata { dir })
}

fn uses_bundled(language_arg: &str, staged: &StagedTessdata) -> bool {
    !language_arg.is_empty() && language_arg.split('+').all(|pack| staged.has_pack(pack))
}

/// PuthiBook's Tesseract recognizer: uses the bundled Bengali/English tessdata
/// whenever every requested pack is staged, and the program's own tessdata for
/// other languages. If the bundled data cannot be staged or probed, it degrades to
/// the program's own tessdata instead of disabling Tesseract altogether.
pub struct BanglaOcr {
    bundled: Option<TesseractCli>,
    system: Option<TesseractCli>,
    /// Keeps the staged tessdata directory alive for as long as the clients use it.
    _staged: Option<StagedTessdata>,
}

impl BanglaOcr {
    fn with_system(system: TesseractCli) -> Self {
        let program = system.program().to_path_buf();
        let staged = stage_tessdata().ok();
        let bundled = staged.as_ref().and_then(|staged| TesseractCli::at_with_tessdata(program, staged.path().to_path_buf()));
        Self { bundled, system: Some(system), _staged: staged }
    }

    /// The Tesseract program from `$PUTHIBOOK_TESSERACT` or the PATH, with the
    /// bundled Bengali/English tessdata staged when possible.
    ///
    /// # Errors
    ///
    /// [`OcrError::NoTesseract`] when no usable program answers `--list-langs`.
    pub fn find() -> Result<Self, OcrError> {
        let system =
            TesseractCli::find().ok_or_else(|| OcrError::NoTesseract("the tesseract program was not found or did not answer --list-langs".into()))?;
        Ok(Self::with_system(system))
    }

    /// [`BanglaOcr::find`] for an explicit Tesseract program path.
    ///
    /// # Errors
    ///
    /// [`OcrError::NoTesseract`] when `program` is not an absolute, existing,
    /// executable file that answers `--list-langs`.
    pub fn at(program: PathBuf) -> Result<Self, OcrError> {
        if !pdfcraft_ocr::tesseract::program_is_usable(&program) {
            return Err(OcrError::NoTesseract(format!("{} is not an absolute path to an existing executable file", program.display())));
        }
        let system = TesseractCli::at(program).ok_or_else(|| OcrError::NoTesseract("the tesseract program did not answer --list-langs".into()))?;
        Ok(Self::with_system(system))
    }

    /// The directory holding the staged bundled packs (`ben.traineddata`,
    /// `eng.traineddata`, `configs/tsv`), when staging succeeded.
    #[must_use]
    pub fn staged_path(&self) -> Option<&Path> {
        self._staged.as_ref().map(StagedTessdata::path)
    }
}

impl Recognizer for BanglaOcr {
    fn id(&self) -> &'static str {
        "tesseract"
    }

    fn available(&self) -> bool {
        self.bundled.as_ref().is_some_and(|cli| cli.available()) || self.system.as_ref().is_some_and(|cli| cli.available())
    }

    fn languages(&self) -> Vec<(String, String)> {
        let mut out: Vec<(String, String)> = Vec::new();
        for cli in [self.system.as_ref(), self.bundled.as_ref()].into_iter().flatten() {
            for (code, name) in cli.languages() {
                if !out.iter().any(|(have, _)| have.eq_ignore_ascii_case(&code)) {
                    out.push((code, name));
                }
            }
        }
        out
    }

    fn recognize(&self, image: &OcrImage, options: &RecognizeOptions) -> Result<Vec<Line>, OcrError> {
        let arg = pdfcraft_ocr::tesseract::language_arg(&options.language)?;
        let cli = match (&self.bundled, &self._staged, &self.system) {
            (Some(bundled), Some(staged), _) if uses_bundled(&arg, staged) => bundled,
            (_, _, Some(system)) => system,
            (Some(bundled), _, None) => bundled,
            _ => return Err(OcrError::NoTesseract("the tesseract program is not available".into())),
        };
        cli.recognize(image, options)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_languages_present_in_the_staged_bundle_use_it() {
        let staged = stage_tessdata().expect("stage bundled packs");
        assert!(uses_bundled("ben+eng", &staged));
        assert!(uses_bundled("ben", &staged));
        assert!(uses_bundled("eng", &staged));
        assert!(!uses_bundled("fra", &staged));
        assert!(!uses_bundled("ben+fra", &staged));
        assert!(!uses_bundled("", &staged));
    }
}
