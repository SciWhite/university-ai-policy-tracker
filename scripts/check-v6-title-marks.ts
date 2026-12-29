import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { UniversityHomepageMark } from "../apps/web/components/university-homepage-mark";
import credits from "../apps/web/lib/university-mark-attributions.json";
import titles from "../apps/web/lib/university-marks-title.json";

const web = createRequire(new URL("../apps/web/package.json", import.meta.url));
const { renderToStaticMarkup } = web("react-dom/server");

export function checkV6TitleMarks(slugs: readonly string[]) {
  assert.notEqual(process.env.NODE_ENV, "development", "Run the export check without private development marks");
  assert.ok(slugs.length, "No V6 schools found in the active content pointer");
  const required = Object.entries(titles.entries).filter(([, mark]) => mark.limitations.some(limit => limit === "attribution_required"));
  assert.deepEqual(Object.keys(credits).sort(), required.map(([slug]) => slug).sort(), "Title mark credits must match attribution requirements");
  for (const credit of Object.values(credits)) {
    assert.ok(credit.name.trim());
    assert.equal(new URL(credit.url).protocol, "https:");
  }
  const missing: string[] = [];
  for (const slug of slugs) {
    const html = renderToStaticMarkup(UniversityHomepageMark({ slug, name: slug }));
    const src = html.match(/<img [^>]*src="(\/assets\/university-marks\/[^"]+\.webp)"/)?.[1];
    if (!src) {
      missing.push(slug);
      continue;
    }
    const bytes = readFileSync(web.resolve("./public" + src));
    assert.equal(bytes.toString("ascii", 8, 12), "WEBP", slug);
    assert.match(html, /<img [^>]*height="[1-9]\d*"/, slug);
    const entry = titles.entries[slug as keyof typeof titles.entries];
    if (entry) {
      assert.ok(entry.height > 0, slug);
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
}
