import { defineFilePond } from "filepond";
import { FileSizeValidator } from "filepond/extensions";
import { locale } from "filepond/locales/en-gb.js";

import { summarizeEntries, toMaxSizeValue } from "./upload-logic.js";

let defined = false;

function ensureDefined() {
  if (!defined) {
    // The size validator is not part of FilePond's default extension set.
    defineFilePond({ locale, extensions: [FileSizeValidator] });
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
