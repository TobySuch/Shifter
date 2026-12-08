import { defineFilePond } from "filepond";
import { FileSizeValidator } from "filepond/extensions";
import { locale } from "filepond/locales/en-gb.js";

import { summarizeEntries, toMaxSizeValue } from "./upload-logic.js";

let defined = false;

// The file rows take their colours from variables FilePond declares inside
// its shadow DOM, which page CSS cannot override, so add a sheet to the
// shadow root: primary-blue rows, white text, round dark remove buttons.
const entryTheme = new CSSStyleSheet();
entryTheme.replaceSync(`
  file-pond-entry-list {
    --entry-color: #fff;
    --entry-background-color: var(--color-primary, #114c92);
    --entry-border-radius: 0.5rem;
    --entry-border: none;
  }
  file-pond-entry-list::part(entry-button),
  file-pond-entry-list::part(entry-button-pile) {
    --btn-border-radius: 50%;
    --btn-background-color: rgb(0 0 0 / 0.6);
  }
`);

function applyEntryTheme(element) {
  const root = element.shadowRoot;
  if (root && !root.adoptedStyleSheets.includes(entryTheme)) {
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, entryTheme];
  }
}

function ensureDefined() {
  if (!defined) {
    // The size validator is not part of FilePond's default extension set.
    defineFilePond({
      locale: {
        ...locale,
        descriptionBrowseDrop: "Drag & Drop your files or [Browse]",
        // The size limit uses a 1024 base (KiB, MiB, ...); show it as KB,
        // MB, ... like the rest of the site.
        unitKiB: "KB",
        unitMiB: "MB",
        unitGiB: "GB",
        unitTiB: "TB",
      },
      extensions: [FileSizeValidator] });
    defined = true;
  }
}

// Creates a detached <file-pond> element and wraps it in the small interface
// the upload page needs; the caller appends pond.element.
//
// options: { name, maxFileSize } (maxFileSize in bytes, 1 KB = 1024 bytes to
// match the server's limit).
export function createFilePond({ name, maxFileSize }) {
  ensureDefined();

  const element = document.createElement("file-pond");
  const input = document.createElement("input");
  input.type = "file";
  input.name = name;
  element.appendChild(input);
  element.multiple = true;
  element.noAttribution = true;
  element.maxSize = toMaxSizeValue(maxFileSize);

  let summary = { files: [], errors: [] };
  const listeners = [];

  const refresh = () => {
    summary = summarizeEntries(element.currentEntries, maxFileSize);
    listeners.forEach((listener) => listener(summary));
  };

  element.addEventListener("entrieschange", refresh);
  // Validation results arrive after the entry is added, so also refresh
  // whenever an entry is updated.
  let stopUpdates = () => {};
  const subscribeToUpdates = () => {
    stopUpdates();
    stopUpdates = element.on("updateEntry", refresh);
  };
  element.addEventListener("connected", subscribeToUpdates);
  element.addEventListener("connected", () => applyEntryTheme(element));

  return {
    element,
    // listener receives { files: [{ filename, file }], errors: [string] }
    onChange: (listener) => listeners.push(listener),
    getFiles: () => summary.files,
    setDisabled: (disabled) => {
      element.disabled = disabled;
    },
    destroy: () => {
      stopUpdates();
      element.removeEventListener("entrieschange", refresh);
      element.removeEventListener("connected", subscribeToUpdates);
      listeners.length = 0;
    },
  };
}
