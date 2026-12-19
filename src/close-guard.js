// Decides what happens when the window closes with unsaved changes.
//
// Pure coordination: the caller supplies the dirty check, the dialog, the
// save request and the action that really closes the window. Keeping them
// injectable makes the close sequence unit-testable without Electron.
function createCloseGuard({ isDirty, askUser, requestSave, onDecide }) {
  let deciding = false;

  /**
   * @param {{preventDefault?: Function}} event Electron close event.
   * @returns {Promise<boolean>} true when this call intercepted the close.
   */
  return async function handleClose(event) {
    if (!isDirty()) return false;
    if (event && typeof event.preventDefault === "function") event.preventDefault();
    if (deciding) return true; // one dialog at a time
    deciding = true;
    try {
      const choice = await askUser();
      if (choice === "cancel") return true;
      if (choice === "save") {
        const saved = await requestSave();
        if (!saved) return true;
      }
      onDecide(choice);
      return true;
    } finally {
      deciding = false;
    }
  };
}

module.exports = { createCloseGuard };
