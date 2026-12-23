(function() {
  

  // State
  let pageCount = 0;    // total pages
  let printMode = "all"; // all, current, range
  let orientation = "auto"; // auto, portrait, landscape
  let scaleMode = "actual"; // actual, fit, shrink, custom
  let copies = 1;

  // Elements
  const dialog = document.getElementById("print-dialog");
  const closeBtn = dialog?.querySelector(".print-dialog-close");
  const cancelBtn = document.getElementById("print-cancel");
  const printBtn = document.getElementById("print-print");

  const printerSelect = document.getElementById("print-printer");
  const pagesAll = document.getElementById("print-pages-all");
  const pagesCurrent = document.getElementById("print-pages-current");
  const pagesRange = document.getElementById("print-pages-range");
  const pageRangeDiv = document.getElementById("print-dialog-page-range");
  const fromInput = document.getElementById("print-from-page");
  const toInput = document.getElementById("print-to-page");

  const orientationAuto = document.getElementById("print-orient-auto");
  const orientationPortrait = document.getElementById("print-orient-portrait");
  const orientationLandscape = document.getElementById("print-orient-landscape");

  const scaleActual = document.getElementById("print-scale-actual");
  const scaleFit = document.getElementById("print-scale-fit");
  const scaleShrink = document.getElementById("print-scale-shrink");
  const scaleCustom = document.getElementById("print-scale-custom");
  const scaleValue = document.getElementById("print-scale-value");

  const copiesInput = document.getElementById("print-copies");
  const grayscaleInput = document.getElementById("print-grayscale");

  // Initialize once the renderer is ready
  function init(docInstance, totalPages) {
    pageCount = totalPages;

    // Populate printer list via IPC
    window.electron.invoke("puthibook:print-printers").then(printers => {
      printerSelect.innerHTML = "";
      const defaultOption = document.createElement("option");
      defaultOption.value = "";
      defaultOption.textContent = "Default printer";
      printerSelect.appendChild(defaultOption);
      printers.forEach(p => {
        const opt = document.createElement("option");
        opt.value = p.name;
        opt.textContent = p.name;
        printerSelect.appendChild(opt);
      });
      // Select the default/first printer
      if (printers.length > 0) printerSelect.value = printers[0].name;
    });

    // Page range inputs - limit to valid pages
    if (fromInput) fromInput.max = pageCount;
    if (toInput) toInput.max = pageCount;

    // Radio button change handlers
    if (pagesAll) pagesAll.onchange = updatePageRangeUI;
    if (pagesCurrent) pagesCurrent.onchange = updatePageRangeUI;
    if (pagesRange) pagesRange.onchange = updatePageRangeUI;

    // Orientation change handlers
    if (orientationAuto) orientationAuto.onchange = () => setOrientation("auto");
    if (orientationPortrait) orientationPortrait.onchange = () => setOrientation("portrait");
    if (orientationLandscape) orientationLandscape.onchange = () => setOrientation("landscape");

    // Scale mode change handlers
    if (scaleActual) scaleActual.onchange = () => setScaleMode("actual");
    if (scaleFit) scaleFit.onchange = () => setScaleMode("fit");
    if (scaleShrink) scaleShrink.onchange = () => setScaleMode("shrink");
    if (scaleCustom) scaleCustom.onchange = () => setScaleMode("custom");

    // Copy input
    if (copiesInput) copiesInput.onchange = () => {
      const v = Math.max(1, Math.min(99, parseInt(copiesInput.value) || 1));
      copiesInput.value = v;
      copies = v;
    };

    // Grayscale toggle
    let grayscale;
if (grayscaleInput) grayscaleInput.onchange = () => {
      grayscale = grayscaleInput.checked;
    };

    // Initial UI state
    updatePageRangeUI();
    setOrientation("auto");
    setScaleMode("actual");
  }

  function updatePageRangeUI() {
    if (!pagesAll || !pagesCurrent || !pagesRange || !pageRangeDiv) return;
    if (pagesAll.checked) {
      pageRangeDiv.style.display = "none";
      printMode = "all";
    } else if (pagesCurrent.checked) {
      pageRangeDiv.style.display = "none";
      printMode = "current";
      pageCount = 1; // reuse variable; current page is 1 in our context
      if (fromInput) fromInput.value = 1;
      if (toInput) toInput.value = 1;
    } else if (pagesRange.checked) {
      pageRangeDiv.style.display = "";
      printMode = "range";
    }
  }

  function setOrientation(mode) {
    orientation = mode;
    if (orientationAuto) orientationAuto.checked = mode === "auto";
    if (orientationPortrait) orientationPortrait.checked = mode === "portrait";
    if (orientationLandscape) orientationLandscape.checked = mode === "landscape";
  }

  function setScaleMode(mode) {
    scaleMode = mode;
    if (scaleActual) scaleActual.checked = mode === "actual";
    if (scaleFit) scaleFit.checked = mode === "fit";
    if (scaleShrink) scaleShrink.checked = mode === "shrink";
    if (scaleCustom) scaleCustom.checked = mode === "custom";
    if (scaleValue) {
      if (mode === "custom") scaleValue.focus();
      else scaleValue.value = "100";
    }
    if (mode === "custom") {
      if (scaleValue) scaleValue.removeAttribute("disabled");
    } else {
      if (scaleValue) scaleValue.disabled = true;
    }
  }

  // Open the print dialog
  function show(docInstance, totalPages) {
    init(docInstance, totalPages);
    dialog.hidden = false;
    // Focus the first interactive element
    if (printerSelect) printerSelect.focus();
  }

  // Hide the print dialog and dispatch completion event
  function close(printed) {
    dialog.hidden = true;
    dialog.removeAttribute("aria-hidden");
    const event = new CustomEvent("dialog-hide", { detail: { printed } });
    document.dispatchEvent(event);
  }

  // Validate and send print job to main process
  async function submitPrint() {
    // Determine pages to print
    let pages = null; // null = all pages

    if (printMode === "range") {
      let from = parseInt(fromInput?.value || "1") || 1;
      let to = parseInt(toInput?.value || String(pageCount)) || pageCount;
      if (from < 1) from = 1;
      if (to > pageCount) to = pageCount;
      if (from > to) [from, to] = [to, from];
      pages = `${from}-${to}`;
    }

    // Determine scale
    let scaleFactor = null;
    if (scaleMode === "custom" && scaleValue) {
      const cv = parseInt(scaleValue.value) || 100;
      scaleFactor = Math.max(10, Math.min(500, cv)) / 100;
    } else if (scaleMode === "fit") {
      scaleFactor = 1; // Fit is handled by print-to-PDF or native fit
    }
    // 'actual' and 'shrink' use default scale (1.0 or PRINT_RENDER_SCALE from renderer)

    // Build print options payload
    const job = {
      printerName: printerSelect?.value || "",
      copies: Math.max(1, Math.min(99, parseInt(copiesInput?.value) || 1)),
      grayscale: grayscaleInput?.checked ?? true,
      pageRanges: pages ? [pages] : undefined,
      orientation,
      scaleFactor,
    };

    // Send to main process for actual printing
    try {
      const result = await window.electron.invoke("puthibook:print", job);
      if (result && result.cancelled) {
        // User canceled in the main process dialog
      }
    } catch (err) {
      console.error("Print failed:", err);
    }

    // Always close the custom dialog after sending
    close(true);
  }

  // Wire up events
  if (closeBtn) closeBtn.onclick = () => { close(false); };
  if (cancelBtn) cancelBtn.onclick = () => { close(false); };
  if (printBtn) printBtn.onclick = () => { submitPrint(); };

  // Close when clicking outside the modal content
  if (dialog) {
    dialog.onclick = (e) => {
      if (e.target === dialog) close(false);
    };
  }

  // Export public API
  // Close function for print dialog
function hide() {
  close(false);
}

window.printDialog = { show, hide };
})();