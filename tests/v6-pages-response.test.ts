import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { setImmediate } from "node:timers/promises";
import { exportV6Revision } from "../scripts/export-v6-shards";
import { V6ArtifactStore, resetV6ArtifactCache, v6ArtifactStats } from "../apps/web/lib/v6-artifact-store";
import type { PublishedV6Package } from "../apps/web/lib/policy-v6-published";
import { v6PagesResponse } from "../apps/web/lib/v6-pages-response";
import { GET as latest } from "../apps/web/app/api/public/v1/policy-pages/v6.json/route";
import { GET as revision } from "../apps/web/app/api/public/v1/policy-pages/v6/revisions/[revision]/route";

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "v6-response-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const sample = {
    schemaVersion: "uapt-v6-published-pages-v1", publicationApproved: true, releaseId: "r1",
    slugs: ["a", "b"], v5Slugs: [], extra: { 'a"b': [false, 1, null, {}] },
    locales: { zh: {
      views: { a: { quote: '引文\n"🙂"'.repeat(5000) }, b: { quote: "second school" } },
      schools: [{ slug: "a", name: "甲" }, { slug: "b", name: "乙" }]
    } }
  };
  const text = JSON.stringify(sample);
  exportV6Revision(root, "public-v6-pages", "r1", Buffer.from(text));
  const index = JSON.parse(readFileSync(join(root, "sharded/index.json"), "utf8"));
  const data = new V6ArtifactStore(root, index).view<PublishedV6Package>("r1")!;
  resetV6ArtifactCache();
  return { data, root, text };
}

test("streamed page shards preserve JSON bytes, unknown fields, ordered arrays and Unicode", async t => {
  const { data, text } = fixture(t);
  const response = v6PagesResponse(data, new AbortController().signal);
  const output = await response.text();
  assert.equal(output, text);
  assert.deepEqual(JSON.parse(output), JSON.parse(JSON.stringify(data)));
});

test("a paused client reads only the first shard and cancellation stops a pending pull", async t => {
  const { data } = fixture(t);
  const reader = v6PagesResponse(data, new AbortController().signal).body!.getReader();
  assert.equal(v6ArtifactStats().files, 0);
  assert.ok((await reader.read()).value);
  await setImmediate();
  assert.equal(v6ArtifactStats().files, 1);
  const pending = reader.read();
  await reader.cancel();
  assert.equal((await pending).done, true);
  await setImmediate();
  assert.equal(v6ArtifactStats().files, 1);
});

test("aborting the request stops the next read before touching another school", async t => {
  const { data } = fixture(t);
  const controller = new AbortController();
  const reader = v6PagesResponse(data, controller.signal).body!.getReader();
  await reader.read();
  controller.abort();
  await assert.rejects(reader.read(), { name: "AbortError" });
  assert.equal(v6ArtifactStats().files, 1);
});

test("a corrupt later shard breaks the stream instead of returning partial JSON as successful", async t => {
  const { data, root } = fixture(t);
  const reader = v6PagesResponse(data, new AbortController().signal).body!.getReader();
  await reader.read();
  const raw = JSON.stringify({ quote: "second school" }) + "\n";
  const hash = createHash("sha256").update(raw).digest("hex");
  const file = join(root, "sharded/objects", hash + ".json");
  assert.equal(readFileSync(file, "utf8"), raw);
  writeFileSync(file, raw.replace("second", "broken"));
  await assert.rejects(reader.read(), /V6 artifact changed/);
});

test("both page routes keep JSON headers and missing revision behavior", async t => {
  const old = process.env.UAPT_V6_PUBLISHED_PAGES;
  process.env.UAPT_V6_PUBLISHED_PAGES = "1";
  t.after(() => {
    if (old === undefined) delete process.env.UAPT_V6_PUBLISHED_PAGES;
    else process.env.UAPT_V6_PUBLISHED_PAGES = old;
  });
  const request = new Request("http://localhost/");
  const { releaseId } = JSON.parse(readFileSync("data/public-v6-pages/current.json", "utf8"));
  const current = latest(request);
  assert.equal(current.headers.get("Cache-Control"), "private, no-store, no-transform");
  const byId = (id: string) => revision(request, { params: Promise.resolve({ revision: id }) });
  for (const response of [current, await byId(releaseId + ".json"), await byId(releaseId)]) {
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Content-Type"), "application/json");
    await response.body!.cancel();
  }
  const missing = await byId("missing.json");
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { error: "Revision not found" });
});
