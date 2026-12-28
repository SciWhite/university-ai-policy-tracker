import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { exportV6Revision, exportV6RevisionValue, normalizeJson } from "../scripts/export-v6-shards";

const roots: string[] = [];
const root = () => { const dir = mkdtempSync(path.join(tmpdir(), "uapt-shards-")); roots.push(dir); return dir; };
afterEach(() => { for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true }); });
const files = (dir: string) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile())
  .map(f => path.relative(dir, path.join(f.parentPath, f.name))).sort().map(f => [f, readFileSync(path.join(dir, f), "utf8")]);

test("hashes and normalizes exactly like JSON.stringify", () => {
    const value = { b: 1, a: [1, undefined, { x: undefined, y: "\u2028é\"" }, []], n: null, d: new Date(0), e: {}, u: undefined, deep: { a: { b: { c: { d: [1, 2] } } } } };
    const text = JSON.stringify(value) + "\n";
    for (const depth of [0, 1, 2, 4, 9]) {
      const result = normalizeJson(value, depth);
      assert.equal(result.sha256, createHash("sha256").update(text).digest("hex"));
      assert.equal(JSON.stringify(result.normalized) + "\n", text);
    }
  });

test("writes the same files as the whole-string export", () => {
    const value = { schemaVersion: "uapt-bounded-public-history-v1", basisRevision: "r1", records: { one: { a: [1, { b: "中" }], gone: undefined }, two: { c: null } } };
    const [whole, pieces] = [root(), root()];
    exportV6Revision(whole, "public-v6-history", "r1", Buffer.from(JSON.stringify(value) + "\n"));
    exportV6RevisionValue(pieces, "public-v6-history", "r1", value);
    assert.deepEqual(files(pieces), files(whole));
});
