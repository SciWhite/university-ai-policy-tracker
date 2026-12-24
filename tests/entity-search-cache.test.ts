import assert from "node:assert/strict";
import test from "node:test";
import {
  activeContent,
  resetContentRuntimeForTests,
  selectContentForTools
} from "../apps/web/lib/content-runtime";
import {
  SEARCH_QUERY_MAX_CHARS,
  SEARCH_QUERY_MAX_WORDS,
  boundSearchQuery,
  getEntityResolutionRecords,
  getSearchIndexRecords,
  getSearchIndexResponse,
  searchIndexRecords,
  type SearchIndexRecord
} from "../apps/web/lib/entity-search";

process.env.UAPT_V6_PUBLISHED_PAGES = "1";
process.env.UAPT_DISABLE_INTERNAL_FETCH = "1";

const record = (entitySlug: string, entityName: string, aliases: string[], summary: string): SearchIndexRecord => ({
  entitySlug,
  entityName,
  entityType: "university",
  aliases,
  canonicalUrl: `https://example.org/${entitySlug}`,
  publicJsonUrl: `https://example.org/${entitySlug}.json`,
  claimCount: 3,
  sourceCount: 2,
  reviewState: "agent_reviewed",
  searchTokens: [entitySlug, ...entityName.toLowerCase().split(" ")],
  fields: { summary, analysisDimensions: [], claimSummaries: [], sourceTitles: [] }
});

const fixtures = [
  record("example-university", "Example University", ["EU", "示例大学"], "Example University publishes an AI disclosure rule."),
  record("sample-institute", "Sample Institute of Technology", ["SIT"], "Sample Institute covers generative AI in coursework.")
];

test("queries within the limits are returned unchanged", () => {
  for (const query of ["", "MIT", "  北京大学 ", "Université de Montréal", "a  b\tc"]) {
    assert.equal(boundSearchQuery(query), query);
  }
  const twenty = Array.from({ length: SEARCH_QUERY_MAX_WORDS }, (_, index) => `w${index}`).join(" ");
  assert.equal(boundSearchQuery(twenty), twenty);
  assert.equal(boundSearchQuery(`${twenty}   `), `${twenty}   `);
});

test("long queries are cut to the character and word limits", () => {
  const long = "a".repeat(SEARCH_QUERY_MAX_CHARS + 50);
  assert.equal(boundSearchQuery(long), "a".repeat(SEARCH_QUERY_MAX_CHARS));

  // Characters count as code points, so a cut never splits a surrogate pair.
  const emoji = "😀".repeat(SEARCH_QUERY_MAX_CHARS + 1);
  assert.equal(Array.from(boundSearchQuery(emoji)).length, SEARCH_QUERY_MAX_CHARS);
  assert.equal(boundSearchQuery(emoji), "😀".repeat(SEARCH_QUERY_MAX_CHARS));

  const words = Array.from({ length: SEARCH_QUERY_MAX_WORDS + 5 }, (_, index) => `w${index}`);
  assert.equal(boundSearchQuery(words.join("  ")), words.slice(0, SEARCH_QUERY_MAX_WORDS).join("  "));
});

test("very long queries are bounded and do not throw", () => {
  const huge = Array.from({ length: 5000 }, () => "example").join(" ");
  assert.deepEqual(
    searchIndexRecords(fixtures, huge),
    searchIndexRecords(fixtures, Array.from({ length: SEARCH_QUERY_MAX_WORDS }, () => "example").join(" "))
  );
  // Punctuation splits into more words only after normalizing; the word limit still holds.
  const punctuated = Array.from({ length: 80 }, (_, index) => (index === 0 ? "example" : `x${index}`)).join(",");
  const firstWords = punctuated.split(",").slice(0, SEARCH_QUERY_MAX_WORDS).join(" ");
  assert.deepEqual(searchIndexRecords(fixtures, punctuated), searchIndexRecords(fixtures, firstWords));
  assert.deepEqual(searchIndexRecords(fixtures, "中".repeat(10_000)), searchIndexRecords(fixtures, "中".repeat(SEARCH_QUERY_MAX_CHARS)));
});

test("records built in a test, not by the index, are matched the same way", () => {
  assert.equal(searchIndexRecords(fixtures, "示例大学")[0]?.entitySlug, "example-university");
  assert.equal(searchIndexRecords(fixtures, "SIT")[0]?.entitySlug, "sample-institute");
  assert.equal(searchIndexRecords(fixtures, "disclosure")[0]?.sourceBackedSnippet, fixtures[0].fields.summary);
  assert.deepEqual(searchIndexRecords(fixtures, "   "), []);
});

test("search indexes are built once per content release and rebuilt after a switch", async () => {
  try {
    const workspace = activeContent();
    selectContentForTools({ ...workspace, contentId: "entity-search-cache-a" });
    const firstIndex = await getSearchIndexRecords();
    const firstEntities = await getEntityResolutionRecords();
    assert.ok(firstIndex.length > 0);
    assert.strictEqual(await getSearchIndexRecords(), firstIndex);
    assert.strictEqual(await getEntityResolutionRecords(), firstEntities);

    selectContentForTools({ ...workspace, contentId: "entity-search-cache-b" });
    const secondIndex = await getSearchIndexRecords();
    const secondEntities = await getEntityResolutionRecords();
    assert.notStrictEqual(secondIndex, firstIndex);
    assert.notStrictEqual(secondEntities, firstEntities);
    // Same files under a new release id: the rebuilt index has the same content.
    assert.deepEqual(secondIndex, firstIndex);
    assert.deepEqual(secondEntities, firstEntities);
    assert.deepEqual(searchIndexRecords(secondIndex, "MIT"), searchIndexRecords(firstIndex, "MIT"));
  } finally {
    resetContentRuntimeForTests();
  }
});

test("the public search index keeps its record shape", async () => {
  const response = await getSearchIndexResponse();
  const keys = new Set(response.data.records.flatMap((entry) => Object.keys(entry)));
  assert.deepEqual([...keys].sort(), [
    "aliases",
    "canonicalUrl",
    "claimCount",
    "confidence",
    "country",
    "entityName",
    "entitySlug",
    "entityType",
    "fields",
    "lastCheckedAt",
    "publicJsonUrl",
    "region",
    "reviewState",
    "searchTokens",
    "sourceCount"
  ]);
  const serialized = JSON.parse(JSON.stringify(response.data.records[0]));
  assert.deepEqual(Object.keys(serialized.fields).sort(), ["analysisDimensions", "claimSummaries", "sourceTitles", "summary"]);
});
