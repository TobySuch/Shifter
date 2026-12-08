import { describe, expect, it } from "vitest";

import {
  summarizeEntries,
  toMaxSizeValue,
  errorSource,
  expiryToIso,
  formatBytes,
  zipFileName,
} from "../../assets/js/upload/upload-logic.js";

describe("zipFileName", () => {
  it.each([
    ["holiday", "holiday.zip"],
    ["  holiday  ", "holiday.zip"],
    ["holiday.ZIP", "holiday.zip"],
    ["", "combined.zip"],
    [undefined, "combined.zip"],
  ])("%j -> %s", (input, expected) => {
    expect(zipFileName(input)).toBe(expected);
  });
});

describe("expiryToIso", () => {
  it("converts a local datetime-local value to UTC ISO", () => {
    // Tests run with TZ=UTC (see tests/setup.js).
    expect(expiryToIso(true, "2030-01-02T03:04")).toBe(
      "2030-01-02T03:04:00.000Z",
    );
  });

  it("returns null when expiry is disabled", () => {
    expect(expiryToIso(false, "2030-01-02T03:04")).toBeNull();
  });

  it("returns null for an empty or invalid value", () => {
    expect(expiryToIso(true, "")).toBeNull();
    expect(expiryToIso(true, "not a date")).toBeNull();
  });
});

describe("errorSource", () => {
  it.each([
    [{ expiry_datetime: ["x"] }, "expiry"],
    [{ size: ["x"] }, "file"],
    [{ filename: ["x"] }, "file"],
    [{ __all__: ["x"] }, "server"],
    [null, "server"],
  ])("%j -> %s", (errors, expected) => {
    expect(errorSource(errors)).toBe(expected);
  });
});

describe("summarizeEntries", () => {
  const file = (name) => new File(["x"], name);
  const valid = (name) => ({ id: name, file: file(name), extensionState: {} });
  const invalid = (name, subcode) => ({
    id: name,
    file: file(name),
    extensionState: {
      FileSizeValidator: {
        status: { type: "error", code: "VALIDATION_INVALID", subcode },
      },
    },
  });

  it("returns files and no errors for valid entries", () => {
    const entry = valid("a.txt");
    const { files, errors } = summarizeEntries([entry], 1024);

    expect(files).toEqual([{ filename: "a.txt", file: entry.file }]);
    expect(errors).toEqual([]);
  });

  it("ignores system statuses", () => {
    const entry = {
      ...valid("a.txt"),
      extensionState: {
        FileSizeValidator: {
          status: { type: "system", code: "VALIDATION_BUSY" },
        },
      },
    };

    expect(summarizeEntries([entry], 1024).errors).toEqual([]);
  });

  it("describes an oversized file and excludes it from files", () => {
    const { files, errors } = summarizeEntries(
      [valid("ok.txt"), invalid("big.bin", "VALIDATION_FILE_SIZE_OVERFLOW")],
      5 * 1024 * 1024,
    );

    expect(files.map((f) => f.filename)).toEqual(["ok.txt"]);
    expect(errors).toEqual([
      "big.bin is too large. Maximum file size is 5.0 MB.",
    ]);
  });

  it("falls back to a generic message for other errors", () => {
    const { errors } = summarizeEntries([invalid("a.txt", "OTHER")], 1024);

    expect(errors).toEqual(["a.txt could not be added."]);
  });

  it("skips entries without a file (directories)", () => {
    expect(summarizeEntries([{ id: "d", entries: [] }], 1024)).toEqual({
      files: [],
      errors: [],
    });
  });
});

describe("formatBytes", () => {
  it.each([
    [0, "0 B"],
    [1023, "1023 B"],
    [1024, "1.0 KB"],
    [5 * 1024 * 1024 * 1024, "5.0 GB"],
  ])("%d -> %s", (input, expected) => {
    expect(formatBytes(input)).toBe(expected);
  });
});

describe("toMaxSizeValue", () => {
  // FilePond 5 stores maxSize as an attribute and reads a bare number
  // string as an invalid size, silently disabling the limit. A KiB value
  // is read with a 1024 base, matching the server's limit.
  it.each([
    [5 * 1024 * 1024, "5120 KiB"],
    [5 * 1024 ** 3, "5242880 KiB"],
    [1536, "1.5 KiB"],
  ])("%d bytes -> %s", (bytes, expected) => {
    expect(toMaxSizeValue(bytes)).toBe(expected);
  });
});
