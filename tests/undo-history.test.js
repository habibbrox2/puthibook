const { createUndoHistory } = require("../src/undo-history");

function bytes(size) {
  return new Uint8Array(size);
}

describe("createUndoHistory", () => {
  test("keeps the first state as the original baseline", () => {
    const history = createUndoHistory();
    history.record(bytes(4), bytes(4), "rotate", 1);
    history.record(bytes(4), bytes(4), "delete", 2);
    expect(history.snapshots).toHaveLength(3);
    expect(history.snapshots[0].label).toBe("Original");
    expect(history.index).toBe(2);
  });

  test("a new edit after undo discards the redo tail", () => {
    const history = createUndoHistory();
    history.record(bytes(4), bytes(4), "a", 1);
    history.record(bytes(4), bytes(4), "b", 1);
    history.record(bytes(4), bytes(4), "c", 1);
    history.index = 1;
    expect(history.canRedo()).toBe(true);
    history.record(bytes(4), bytes(4), "d", 1);
    expect(history.snapshots.map((entry) => entry.label)).toEqual([
      "Original",
      "a",
      "d",
    ]);
    expect(history.canRedo()).toBe(false);
  });

  test("caps the number of entries", () => {
    const history = createUndoHistory({ maxEntries: 2 });
    for (let i = 0; i < 6; i += 1) {
      history.record(bytes(4), bytes(4), `edit-${i}`, 1);
    }
    expect(history.snapshots.length).toBeLessThanOrEqual(3);
    expect(history.index).toBe(history.snapshots.length - 1);
    expect(history.snapshots[0].label).toBe("Original");
  });

  test("caps retained bytes and adjusts the index", () => {
    const history = createUndoHistory({ maxEntries: 100, maxBytes: 10 });
    for (let i = 0; i < 5; i += 1) {
      history.record(bytes(4), bytes(4), `edit-${i}`, 1);
    }
    expect(history.byteSize()).toBeLessThanOrEqual(10);
    expect(history.snapshots[history.index].label).toBe("edit-4");
  });

  test("protects the original and current snapshot when one document exceeds the budget", () => {
    const history = createUndoHistory({ maxEntries: 100, maxBytes: 1 });
    history.record(bytes(8), bytes(8), "edit-1", 1);
    history.record(bytes(8), bytes(8), "edit-2", 1);
    expect(history.snapshots).toHaveLength(2);
    expect(history.snapshots[0].label).toBe("Original");
    expect(history.snapshots[1].label).toBe("edit-2");
    expect(history.byteSize()).toBe(16); // documented: correctness over budget
  });

  test("copies recorded bytes so later caller mutations cannot corrupt history", () => {
    const history = createUndoHistory();
    const after = bytes(4);
    history.record(bytes(4), after, "edit", 1);
    after[0] = 255;
    expect(history.snapshots[1].bytes[0]).toBe(0);
  });

  test("target() walks the history within bounds", () => {
    const history = createUndoHistory();
    history.record(bytes(4), bytes(4), "a", 1);
    history.record(bytes(4), bytes(4), "b", 2);
    expect(history.target(-1).index).toBe(1);
    expect(history.target(-2).index).toBe(0);
    expect(history.target(-3)).toBeNull();
    expect(history.target(1)).toBeNull();
  });

  test("reset clears everything and notifies the UI", () => {
    const onChange = jest.fn();
    const history = createUndoHistory({ onChange });
    history.record(bytes(4), bytes(4), "a", 1);
    history.reset();
    expect(history.snapshots).toEqual([]);
    expect(history.index).toBe(-1);
    expect(history.canUndo()).toBe(false);
    expect(history.canRedo()).toBe(false);
    expect(onChange).toHaveBeenCalled();
  });
});
