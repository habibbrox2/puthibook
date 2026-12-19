// Atomic file replacement for user documents.
//
// A save must never destroy the last valid file: the new bytes are written to
// a sibling temporary file, flushed to disk, and only then renamed over the
// target. On any failure the temporary file is removed and the target is left
// exactly as it was.
const fs = require("fs");
const path = require("path");

/** A hidden sibling path, so the final rename stays on the same volume. */
function tempPathFor(target) {
  const dir = path.dirname(target);
  const base = path.basename(target);
  return path.join(dir, `.${base}.${process.pid}.${Date.now()}.tmp`);
}

/**
 * Writes `data` to `target` atomically.
 *
 * @param {string} target Absolute destination path.
 * @param {string|Buffer|Uint8Array} data Content to write.
 * @param {string|object} [options] fs.writeFile options (e.g. "utf8").
 */
function writeFileAtomic(target, data, options) {
  const tmp = tempPathFor(target);
  let fd = null;
  try {
    fd = fs.openSync(tmp, "wx");
    fs.writeFileSync(fd, data, options);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmp, target);
  } catch (err) {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch (_) {
        /* descriptor already gone */
      }
    }
    try {
      fs.unlinkSync(tmp);
    } catch (_) {
      /* nothing to clean up */
    }
    throw err;
  }
}

module.exports = { writeFileAtomic };
