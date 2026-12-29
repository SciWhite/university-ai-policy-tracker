import assert from "node:assert/strict";
import test from "node:test";
import titles from "../apps/web/lib/university-marks-title.json";
import { publishedV6Slugs } from "../apps/web/lib/policy-v6-published-gate";
import { checkV6TitleMarks } from "../scripts/check-v6-title-marks";

test("every active V6 school renders a real production header image", () => {
  checkV6TitleMarks(publishedV6Slugs());
});

test("all exported titles have valid files and display limits", () => {
  checkV6TitleMarks(Object.keys(titles.entries));
});

test("an invalid title height fails without changing the environment", () => {
  const slug = Object.keys(titles.entries)[0] as keyof typeof titles.entries;
  const entry = titles.entries[slug];
  const { height } = entry;
  const env = process.env.NODE_ENV;
  try {
    entry.height = 0;
    assert.throws(() => checkV6TitleMarks([slug]), { name: "AssertionError" });
    assert.equal(process.env.NODE_ENV, env);
  } finally { entry.height = height; }
});
