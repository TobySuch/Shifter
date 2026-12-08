import { vi } from "vitest";

// Minimal stand-in for the pond wrapper in assets/js/upload/pond.js, enough
// to drive UploadPage.
export function createFakePond() {
  const listeners = [];
  const pond = {
    options: null,
    element: document.createElement("div"),
    files: [],
    errors: [],
    getFiles: () => pond.files,
    onChange: (listener) => listeners.push(listener),
    setDisabled: vi.fn(),
    destroy: vi.fn(),
    emit() {
      listeners.forEach((l) => l({ files: pond.files, errors: pond.errors }));
    },
    // Test helpers: add a file, or an entry that failed validation.
    simulateAdd(file, error = null) {
      if (error) {
        pond.errors.push(error);
      } else {
        pond.files.push({ filename: file.name, file });
      }
      pond.emit();
    },
    simulateRemoveAll() {
      pond.files = [];
      pond.errors = [];
      pond.emit();
    },
  };
  const factory = vi.fn((options) => {
    pond.options = options;
    return pond;
  });
  return { pond, factory };
}
