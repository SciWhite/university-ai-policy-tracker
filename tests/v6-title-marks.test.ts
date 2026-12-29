import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { UniversityHomepageMark } from "../apps/web/components/university-homepage-mark";
import titles from "../apps/web/lib/university-marks-title.json";
import { publishedV6Slugs } from "../apps/web/lib/policy-v6-published-gate";

const web = createRequire(new URL("../apps/web/package.json", import.meta.url));
const { renderToStaticMarkup } = web("react-dom/server");

test("every active V6 school renders a real production header image", () => {
  const prior = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = "production";
    const slugs = publishedV6Slugs();
    assert.ok(slugs.length, "No V6 schools found in the active content pointer");
    const missing: string[] = [];
    for (const slug of new Set([...slugs, ...Object.keys(titles.entries)])) {
      const html = renderToStaticMarkup(UniversityHomepageMark({ slug, name: slug }));
      const src = html.match(/<img [^>]*src="(\/assets\/university-marks\/[^"]+\.webp)"/)?.[1];
      if (!src) {
        missing.push(slug);
        continue;
      }
      const bytes = readFileSync("apps/web/public" + src);
      assert.equal(bytes.toString("ascii", 8, 12), "WEBP", slug);
      const entry = titles.entries[slug as keyof typeof titles.entries];
      if (entry) {
        assert.equal(entry.role, "title");
        assert.equal(entry.publicationApproved, false);
        assert.equal(entry.publicUseReviewRequired, true);
        assert.equal(src, `${titles.assetPrefix}/${entry.file}`);
        assert.equal(createHash("sha256").update(bytes).digest("hex") + ".webp", entry.file, slug);
        assert.equal(html.includes("university-mark--reversed"), entry.backing === "dark", slug);
        assert.ok(entry.minimumWidth <= entry.maximumWidth && entry.maximumWidth <= entry.width, slug);
      }
    }
    assert.deepEqual(missing, [], "Export a title mark for each missing V6 school: " + missing.join(", "));
  } finally {
    if (prior === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prior;
  }
});
