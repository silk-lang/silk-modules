globalThis.__bundleStep = step => {
  if (step === "platform") {
    const failed = platformChecks();
    if (failed !== "") throw Error("platform checks failed: " + failed);
    document.documentElement.style.overflow = "auto";
  } else if (step === "scrolled") {
    if (!(document.documentElement.scrollTop > 0)) throw Error("page did not scroll");
  } else if (step === "increment") {
    document.querySelector('[aria-label="Increment counter by 1"]').focus();
  } else if (step === "dialog") {
    for (const b of document.querySelectorAll("button")) {
      if (b.textContent.includes("Open Frosted Dialog")) { b.focus(); return; }
    }
    throw Error("dialog trigger missing");
  } else {
    const content = {
      initial: "Hello world", comma: "Hello, world", back: "Hello world",
      split: "Hello /  world", insert: "Hello / new world", compose: "Hello / newka world",
      commit: "Hello / newか world", join: "Hellonewか world"
    };
    if (content[step] && paragraphs() !== content[step] + " / Second paragraph")
      throw Error("Unexpected document at " + step + ": " + paragraphs());
    const sel = editor.state.selection;
    if (step === "focus") {
      if (!editor.hasFocus() || !sel.empty || sel.from <= 1 || sel.from >= 12)
        throw Error("Focus or cursor missing: " + editor.hasFocus() + " at " + sel.from);
      editor.dispatch(editor.state.tr.setSelection(sel.constructor.create(editor.state.doc, 6)));
    }
    if ((step === "comma" && sel.from !== 7) || ((step === "split" || step === "home") && sel.from !== 8))
      throw Error("Bad selection at " + step + ": " + sel.from);
    if (step === "down" && sel.$from.parent.textContent !== "Second paragraph")
      throw Error("ArrowDown left the cursor in " + sel.$from.parent.textContent);
  }
};
