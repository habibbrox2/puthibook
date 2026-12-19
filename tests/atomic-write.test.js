/**
 * @jest-environment node
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { writeFileAtomic } = require("../src/atomic-write");

describe("writeFileAtomic", () => {
  let dir;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "puthiflow-atomic-"));
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test("creates a new file", () => {
    const target = path.join(dir, "new.pdf");
    writeFileAtomic(target, Buffer.from("hello"));
    expect(fs.readFileSync(target, "utf8")).toBe("hello");
  });

  test("replaces an existing file completely", () => {
    const target = path.join(dir, "doc.pdf");
    fs.writeFileSync(target, "old-content-that-is-longer");
    writeFileAtomic(target, Buffer.from("new"));
    expect(fs.readFileSync(target, "utf8")).toBe("new");
  });

  test("writes text with an encoding", () => {
    const target = path.join(dir, "form.json");
    const json = JSON.stringify({ ok: true });
    writeFileAtomic(target, json, "utf8");
    expect(fs.readFileSync(target, "utf8")).toBe(json);
  });

  test("keeps the original file when the final rename fails", () => {
    const target = path.join(dir, "doc.pdf");
    fs.writeFileSync(target, "last-valid-document");
    jest.spyOn(fs, "renameSync").mockImplementationOnce(() => {
      throw new Error("rename failed");
    });

    expect(() => writeFileAtomic(target, Buffer.from("partial"))).toThrow(
      "rename failed"
    );
    expect(fs.readFileSync(target, "utf8")).toBe("last-valid-document");
    expect(fs.readdirSync(dir)).toEqual(["doc.pdf"]);
  });

  test("cleans up the temporary file when the write fails", () => {
    const target = path.join(dir, "doc.pdf");
    fs.writeFileSync(target, "keep-me");
    jest.spyOn(fs, "writeFileSync").mockImplementationOnce(() => {
      throw new Error("disk full");
    });

    expect(() => writeFileAtomic(target, Buffer.from("x"))).toThrow("disk full");
    expect(fs.readFileSync(target, "utf8")).toBe("keep-me");
    expect(fs.readdirSync(dir)).toEqual(["doc.pdf"]);
  });
});
