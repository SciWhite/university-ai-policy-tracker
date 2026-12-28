import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, truncateSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { jsonPieces, jsonSha256, readJsonLines, writeJsonLines } from "../scripts/content-release/large-json";

const value = { a: [1, null, { b: { c: { d: { e: ["中文", "a\nb"] } }, gone: undefined } }], empty: {}, list: [], "k\"ey": "x".repeat(40_000_000), n: 1.5, t: true };

test("pieces, hash and file agree with JSON.stringify", () => {
  const text = JSON.stringify(value), dir = mkdtempSync(path.join(tmpdir(), "large-json-")), file = path.join(dir, "v.ndjson");
  try {
    assert.equal([...jsonPieces(value)].join(""), text);
    assert.equal(jsonSha256(value, "\n"), createHash("sha256").update(text + "\n").digest("hex"));
    writeJsonLines(file, value);
    const back = readJsonLines(file);
    assert.equal(JSON.stringify(back.value), text);
    assert.equal(back.sha256, createHash("sha256").update(readFileSync(file)).digest("hex"));
    truncateSync(file, statSync(file).size - 1);
    assert.throws(() => readJsonLines(file), /Truncated/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
