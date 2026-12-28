/**
 * JSON for packages longer than V8's maximum string length (the page package of about 360 V6 schools).
 * Values are serialized in pieces below a few levels; hashes equal those of plain `JSON.stringify`.
 */
import { createHash } from "node:crypto";
import { closeSync, openSync, readSync, writeSync } from "node:fs";

const DEPTH = 4;
type Json = any;
const omitted = (value: unknown) => value === undefined || typeof value === "function" || typeof value === "symbol";

/** The text of `JSON.stringify(value)`, piece by piece. */
export function* jsonPieces(value: Json, depth = DEPTH): Generator<string> {
  if (depth === 0 || !value || typeof value !== "object" || typeof value.toJSON === "function") { yield JSON.stringify(value) ?? "null"; return; }
  let first = true;
  if (Array.isArray(value)) {
    yield "[";
    for (const item of value) { if (!first) yield ","; first = false; yield* jsonPieces(item, depth - 1); }
    yield "]";
    return;
  }
  yield "{";
  for (const [key, item] of Object.entries(value)) {
    if (omitted(item)) continue;
    yield `${first ? "" : ","}${JSON.stringify(key)}:`; first = false;
    yield* jsonPieces(item, depth - 1);
  }
  yield "}";
}

/** SHA256 of `JSON.stringify(value) + suffix`. */
export function jsonSha256(value: Json, suffix = ""): string {
  const hash = createHash("sha256");
  for (const piece of jsonPieces(value)) hash.update(piece);
  return hash.update(suffix).digest("hex");
}

/** One line per piece: `[path, value]`; a container above the piece depth is an empty object or array followed by its children. */
export function writeJsonLines(file: string, value: Json): void {
  const fd = openSync(file, "wx");
  const line = (row: unknown) => { writeSync(fd, JSON.stringify(row) + "\n"); };
  const walk = (item: Json, at: (string | number)[], depth: number): void => {
    if (depth === 0 || !item || typeof item !== "object" || typeof item.toJSON === "function") return line([at, item ?? null]);
    line([at, Array.isArray(item) ? [] : {}]);
    for (const [key, child] of Object.entries(item)) if (Array.isArray(item) || !omitted(child)) walk(child, [...at, Array.isArray(item) ? Number(key) : key], depth - 1);
  };
  try { walk(value, [], DEPTH); } finally { closeSync(fd); }
}

/** Reads `writeJsonLines` output; the SHA256 is that of the file bytes. */
export function readJsonLines(file: string): { value: Json; sha256: string } {
  const fd = openSync(file, "r"), hash = createHash("sha256"), chunk = Buffer.allocUnsafe(1 << 24);
  let value: Json, pending: Buffer[] = [];
  const take = (text: string) => {
    const [at, item] = JSON.parse(text) as [(string | number)[], Json];
    if (!at.length) { value = item; return; }
    let parent = value;
    for (const key of at.slice(0, -1)) parent = parent[key];
    parent[at.at(-1)!] = item;
  };
  try {
    for (let n = readSync(fd, chunk); n > 0; n = readSync(fd, chunk)) {
      const bytes = chunk.subarray(0, n); hash.update(bytes);
      let start = 0;
      for (let end = bytes.indexOf(10); end >= 0; end = bytes.indexOf(10, start)) {
        take(Buffer.concat([...pending, bytes.subarray(start, end)]).toString("utf8")); pending = []; start = end + 1;
      }
      if (start < n) pending.push(Buffer.from(bytes.subarray(start)));
    }
  } finally { closeSync(fd); }
  if (pending.length || value === undefined) throw new Error(`Truncated JSON lines file: ${file}`);
  return { value, sha256: hash.digest("hex") };
}
