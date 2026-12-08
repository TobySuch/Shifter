// Small framework-free helpers for the upload page.

export const STAY_ON_PAGE_MESSAGE =
  "Stay on this page until upload is finished.";
export const GENERIC_UPLOAD_ERROR = "Error during upload.";
export const DEFAULT_ZIP_NAME = "combined";

export function zipFileName(name) {
  const trimmed = (name || "").trim().replace(/\.zip$/i, "");
  return `${trimmed || DEFAULT_ZIP_NAME}.zip`;
}

// expiryValue is a datetime-local value in the user's timezone; the server
// gets an unambiguous UTC ISO string, or null when there is no expiry.
export function expiryToIso(enableExpiry, expiryValue) {
  if (!enableExpiry || !expiryValue) {
    return null;
  }
  const expiry = new Date(expiryValue);
  return Number.isNaN(expiry.getTime()) ? null : expiry.toISOString();
}

// Which input a server-side validation error belongs to, so the alert can be
// cleared once the user fixes that input.
export function errorSource(errors) {
  if (errors?.expiry_datetime) {
    return "expiry";
  }
  if (errors?.size || errors?.filename) {
    return "file";
  }
  return "server";
}

// FilePond 5 stores maxSize as an attribute and reads a bare number string
// as an invalid size (the limit is silently ignored), so pass a KiB value,
// which is read with a 1024 base like the server's limit.
export function toMaxSizeValue(bytes) {
  return `${bytes / 1024} KiB`;
}

// A FilePond v5 entry is invalid when one of its extensions (e.g. the file
// size validator) reports an error status.
function entryError(entry) {
  return Object.values(entry.extensionState ?? {})
    .map((state) => state?.status)
    .find((status) => status?.type === "error");
}

function describeEntryError(entry, status, maxFileSize) {
  const name = entry.name || entry.file?.name || "File";
  if (status.subcode === "VALIDATION_FILE_SIZE_OVERFLOW") {
    return `${name} is too large. Maximum file size is ${formatBytes(maxFileSize)}.`;
  }
  return `${name} could not be added.`;
}

// Reduces the picker's entries to what the page needs: the files to upload
// and a message for every entry that failed validation.
export function summarizeEntries(entries, maxFileSize) {
  const files = [];
  const errors = [];
  for (const entry of entries) {
    if (!entry.file) {
      continue;
    }
    const status = entryError(entry);
    if (status) {
      errors.push(describeEntryError(entry, status, maxFileSize));
    } else {
      files.push({ filename: entry.file.name, file: entry.file });
    }
  }
  return { files, errors };
}

export function formatBytes(bytes) {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`;
}
