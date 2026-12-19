// Bounded undo/redo history over opaque snapshots.
//
// Each entry is a complete state (the renderer stores whole PDF byte arrays),
// so the history is capped by entry count AND by total bytes: a large document
// must not exhaust memory. Correctness wins over the budget: the original
// snapshot and the current snapshot are never evicted, even if that means the
// byte cap is temporarily exceeded (a document larger than the cap keeps at
// least baseline + current state).

const DEFAULT_MAX_ENTRIES = 20;
const DEFAULT_MAX_BYTES = 256 * 1024 * 1024;

function byteLengthOf(value) {
  if (!value) return 0;
  if (typeof value.byteLength === "number") return value.byteLength;
  if (typeof value.length === "number") return value.length;
  return 0;
}

function copyBytes(value) {
  return value && typeof value.slice === "function" ? value.slice() : value;
}

export function createUndoHistory({
  maxEntries = DEFAULT_MAX_ENTRIES,
  maxBytes = DEFAULT_MAX_BYTES,
  onChange = () => {},
} = {}) {
  return {
    snapshots: [],
    index: -1,
    max: maxEntries,
    maxBytes,

    reset() {
      this.snapshots = [];
      this.index = -1;
      onChange(this);
    },

    /**
     * Records `after` as the new current state. The first record also keeps
     * `before` as the baseline. A new edit after undo discards the redo tail.
     */
    record(before, after, label, page) {
      if (!before || !after) return;
      if (!this.snapshots.length) {
        this.snapshots.push({ bytes: copyBytes(before), label: "Original", page });
        this.index = 0;
      }
      this.snapshots = this.snapshots.slice(0, this.index + 1);
      this.snapshots.push({ bytes: copyBytes(after), label, page });
      this.index = this.snapshots.length - 1;
      this.enforceLimits();
      onChange(this);
    },

    /** Total bytes retained by the history. */
    byteSize() {
      return this.snapshots.reduce(
        (total, entry) => total + byteLengthOf(entry.bytes),
        0
      );
    },

    /** Index of the oldest snapshot that is neither the original nor current. */
    oldestEvictable() {
      for (let i = 1; i < this.snapshots.length; i += 1) {
        if (i !== this.index) return i;
      }
      return -1;
    },

    /** Evicts oldest-first until both the entry and byte caps hold. */
    enforceLimits() {
      while (
        this.snapshots.length > this.max + 1 ||
        this.byteSize() > this.maxBytes
      ) {
        const victim = this.oldestEvictable();
        if (victim < 0) break;
        this.snapshots.splice(victim, 1);
        if (victim < this.index) this.index -= 1;
      }
    },

    /** Returns the snapshot `offset` steps away from the current one. */
    target(offset) {
      const next = this.index + offset;
      if (next < 0 || next >= this.snapshots.length) return null;
      return { snapshot: this.snapshots[next], index: next };
    },

    canUndo() {
      return this.index > 0;
    },

    canRedo() {
      return this.index >= 0 && this.index < this.snapshots.length - 1;
    },
  };
}
