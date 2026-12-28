import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { getLegalPage, universityLegalNotice, type LegalSection } from "../apps/web/lib/legal-copy";
import { organizationIdentity } from "../apps/web/lib/organization-identity";
import { READING_LOCALES } from "../apps/web/lib/language-catalog";

const shape = (sections: readonly LegalSection[]) => sections.map(section => ({
  id: section.id, controls: section.controls, blocks: section.blocks.map(block => typeof block === "string" ? "p" : block.items.length)
}));

test("English and Chinese legal pages have the same sections, anchors and controls", () => {
  for (const kind of ["terms", "privacy"] as const) assert.deepEqual(shape(getLegalPage(kind, "zh").sections), shape(getLegalPage(kind, "en").sections));
  assert.equal(getLegalPage("terms", "fr").lang, "en");
});

test("footer and school page links have their targets", () => {
  assert.ok(getLegalPage("terms", "en").sections.some(section => section.id === "copyright"));
  assert.ok(getLegalPage("privacy", "en").sections.some(section => section.id === "regions"));
  assert.deepEqual(getLegalPage("privacy", "en").sections.flatMap(section => section.controls ?? []), ["analytics", "clarity"]);
});

test("the school notice is translated in every reading language", () => {
  for (const locale of READING_LOCALES.filter(value => value !== "en")) {
    const text = JSON.parse(readFileSync(`apps/web/messages/public-ui/${locale}.json`, "utf8")) as Record<string, string>;
    for (const source of Object.values(universityLegalNotice)) assert.ok(text[source] && text[source] !== source, `${locale}: ${source}`);
  }
});

test("the operator is named the same way everywhere", () => {
  assert.equal(organizationIdentity.founder.name, "Jiaxiang Song");
  for (const file of ["apps/web/lib/legal-copy.ts", "apps/web/lib/trust-content.ts", "apps/web/lib/project-copy.ts", "apps/web/lib/organization-identity.ts", "apps/web/messages/public-ui/en.json", "README.md"])
    assert.doesNotMatch(readFileSync(file, "utf8"), /Sam Song|Canadian company|EdTech|加拿大公司/, file);
});
