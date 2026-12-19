/**
 * @jest-environment node
 */
const { createCloseGuard } = require("../src/close-guard");

function setup({ dirty = true, choice = "cancel", saved = true } = {}) {
  const preventDefault = jest.fn();
  const onDecide = jest.fn();
  const askUser = jest.fn(async () => choice);
  const requestSave = jest.fn(async () => saved);
  const handleClose = createCloseGuard({
    isDirty: () => dirty,
    askUser,
    requestSave,
    onDecide,
  });
  return { handleClose, preventDefault, onDecide, askUser, requestSave, event: { preventDefault } };
}

describe("createCloseGuard", () => {
  test("lets a clean document close without a prompt", async () => {
    const { handleClose, preventDefault, askUser } = setup({ dirty: false });
    await expect(handleClose({ preventDefault })).resolves.toBe(false);
    expect(preventDefault).not.toHaveBeenCalled();
    expect(askUser).not.toHaveBeenCalled();
  });

  test("cancel keeps the window open", async () => {
    const { handleClose, preventDefault, onDecide, event } = setup({ choice: "cancel" });
    await expect(handleClose(event)).resolves.toBe(true);
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(onDecide).not.toHaveBeenCalled();
  });

  test("discard closes the window", async () => {
    const { handleClose, onDecide, event } = setup({ choice: "discard" });
    await handleClose(event);
    expect(onDecide).toHaveBeenCalledWith("discard");
  });

  test("save closes only when the save succeeded", async () => {
    const ok = setup({ choice: "save", saved: true });
    await ok.handleClose(ok.event);
    expect(ok.requestSave).toHaveBeenCalledTimes(1);
    expect(ok.onDecide).toHaveBeenCalledWith("save");

    const failed = setup({ choice: "save", saved: false });
    await failed.handleClose(failed.event);
    expect(failed.onDecide).not.toHaveBeenCalled();
  });

  test("a second close event while deciding does not prompt again", async () => {
    let release;
    const pending = new Promise((resolve) => {
      release = resolve;
    });
    const askUser = jest.fn(() => pending);
    const handleClose = createCloseGuard({
      isDirty: () => true,
      askUser,
      requestSave: async () => false,
      onDecide: jest.fn(),
    });

    const first = handleClose({ preventDefault: jest.fn() });
    const second = handleClose({ preventDefault: jest.fn() });
    release("cancel");
    await Promise.all([first, second]);
    expect(askUser).toHaveBeenCalledTimes(1);
  });
});
