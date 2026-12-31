import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fixtureInput } from "./fixtures/change-event-fixture";
import { buildChangeOverview, buildEventHistories, eventHash, eventPreview } from "../apps/web/lib/change-events";
import { ChangeEventStore, type HistoryManifest } from "../apps/web/lib/public-change-history";
import { PROJECTION_SHARDS, writeProjectionInput } from "../apps/web/lib/change-projection-input";
import { collectContentFiles } from "../scripts/content-release/file-set";
import { detectSchemas } from "../scripts/content-release/lib";
import { copyChangePackage, validateChangePackage } from "../scripts/lib/change-package";
import { retainChangeRevisions } from "../scripts/lib/retain-change-revisions";
import { exportV6Revision } from "../scripts/export-v6-shards";

function fixture(t: test.TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "change-input-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const root = join(dir, "data/public-change-history");
  mkdirSync(join(root, "objects"), { recursive: true });
  const save = (file: string, value: unknown) => writeFileSync(join(root, file), JSON.stringify(value));
  const put = (value: unknown) => {
    const sha256 = eventHash(value), file = `objects/${sha256}.json`;
    save(file, value);
    return { file, sha256, bytes: Buffer.byteLength(JSON.stringify(value)) };
  };
  const input = fixtureInput();
  input.schools.other = { sources: [], currentClaimIds: [], gaps: [] };
  const histories = buildEventHistories(input);
  const { revision, basisSha256, rulesVersion } = input;
  const index = writeProjectionInput(input, put);
  const publish = (projectionInput: HistoryManifest["projectionInput"]) => {
    const manifest = { schemaVersion: "uapt-public-change-history-v2", revision, basisSha256, rulesVersion,
      entries: {}, releases: {}, projectionInput,
      eventHistories: { school: put(histories.school), other: put(histories.other) },
      eventIndex: put(histories.school.events.map(e => ({ ...eventPreview(e), slug: "school" }))) };
    const sha256 = eventHash(manifest), path = `manifest-${sha256}.json`;
    save(path, manifest);
    const store = new ChangeEventStore(root, { path, sha256 });
    save("current.json", store.ref);
    save("revisions.json", {});
    return store;
  };
  return { dir, root, input, histories, publish, put, index };
}

test("legacy and sharded inputs reconstruct identical schools and change events", t => {
  const { input, publish, put, index, histories } = fixture(t);
  assert.deepEqual(publish(put(input)).input(), input);
  const roundTrip = publish(index).input();
  assert.deepEqual(roundTrip, input);
  assert.deepEqual(buildEventHistories(roundTrip), histories);
});

test("school shards warn above 24 MiB and refuse above 32 MiB; legacy files keep the 128 MiB limit", t => {
  const { input, publish, put } = fixture(t);
  const warn = t.mock.method(console, "warn", () => {});
  const write = (bytes: number) => writeProjectionInput(input, value => ({ ...put(value), bytes }));
  const MiB = 1024 * 1024;
  write(24 * MiB);
  assert.equal(warn.mock.callCount(), 0);
  write(24 * MiB + 1);
  assert.match(warn.mock.calls[0].arguments[0], /school exceeds 75%/);
  write(32 * MiB);
  assert.throws(() => write(32 * MiB + 1), /size/);
  assert.throws(() => publish({ ...put(input), bytes: 128 * MiB + 1 }).input(), /size/);
});

test("reject corrupt, missing, duplicate, extra, swapped or misbound school objects", t => {
  const { root, input, publish, put, index } = fixture(t);
  const [a, b] = index.shards;
  for (const shards of [[a], [a, b, a], [a, a], [a, { ...b, slug: "foreign" }],
    [{ ...b, slug: a.slug }, { ...a, slug: b.slug }], [{ ...a, bytes: a.bytes + 1 }, b],
    [{ ...a, bytes: 32 * 1024 * 1024 + 1 }, b], [{ ...a, file: b.file }, b],
    [a, { slug: b.slug, ...put({ slug: b.slug, school: input.schools.school }) }]]) {
    assert.throws(() => publish({ ...index, shards }).input());
  }
  for (const key of ["schemaVersion", "basisSha256", "rulesVersion", "revision"]) {
    assert.throws(() => publish({ ...index, [key]: "unknown" }).input());
  }
  const store = publish(index);
  store.input();
  const file = join(root, a.file);
  writeFileSync(file, Buffer.alloc(a.bytes, 32));
  assert.throws(() => store.input(), /changed/);
  unlinkSync(file);
  assert.throws(() => store.input(), /ENOENT/);
});

test("build, verified package copy and retention include every school object", t => {
  const { dir, root, input, publish, put, index, histories } = fixture(t);
  const store = publish(index);
  const { revision, basisSha256, rulesVersion } = input;
  const overview = { schemaVersion: "uapt-v6-change-overviews-v1" as const, revision, basisSha256, rulesVersion,
    projectionSha256: store.ref.sha256, schools: { school: buildChangeOverview(histories.school, store.ref.sha256) } };
  const { refs } = validateChangePackage(root, store.ref, overview);
  const copy = join(dir, "copy");
  copyChangePackage(root, store.ref, copy, refs);
  assert.deepEqual(new ChangeEventStore(copy, store.ref).input(), input);
  for (const family of ["pages", "records", "history"]) {
    const base = join(dir, "data/public-v6-" + family);
    mkdirSync(join(base, "sharded"), { recursive: true });
    for (const file of ["current.json", "revisions.json", "sharded/index.json"]) {
      writeFileSync(join(base, file), JSON.stringify(file === "sharded/index.json" ? { revisions: {} } : {}));
    }
  }
  const data = join(dir, "data"), next = join(dir, "next");
  mkdirSync(join(next, "public-change-history"), { recursive: true });
  for (const base of [data, next]) {
    exportV6Revision(join(base, "public-v6-change-overviews"), "public-v6-change-overviews", revision, Buffer.from(JSON.stringify(overview)));
  }
  retainChangeRevisions(data, next);
  const files = collectContentFiles(dir).files;
  assert.ok(detectSchemas(dir).schemas.includes(PROJECTION_SHARDS));
  publish(put(input));
  writeFileSync(join(root, "revisions.json"), JSON.stringify({ [revision]: store.ref }));
  const retainedFiles = collectContentFiles(dir).files;
  for (const part of index.shards) {
    assert.ok(files.includes("data/public-change-history/" + part.file));
    assert.ok(retainedFiles.includes("data/public-change-history/" + part.file));
    assert.ok(existsSync(join(next, "public-change-history", part.file)));
  }
  publish(index);
  unlinkSync(join(root, index.shards[1].file));
  assert.throws(() => collectContentFiles(dir), /missing/);
  assert.throws(() => retainChangeRevisions(data, next));
});
