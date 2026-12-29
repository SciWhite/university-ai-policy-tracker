import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { UniversityMarkCredit } from "../apps/web/components/university-mark-credit";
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

test("required logo credits appear alongside the legal notice on school pages only", () => {
  const web = createRequire(new URL("../apps/web/package.json", import.meta.url));
  const render = (pathname: string) => web("react-dom/server").renderToStaticMarkup(UniversityMarkCredit({ pathname }));
  for (const [prefix, label] of [["", "Logo source: "], ["/zh", "校标来源："]]) {
    const html = render(prefix + "/universities/university-of-tasmania");
    assert.ok(html.includes(label));
    assert.ok(html.includes('href="https://www.utas.edu.au/"'));
    assert.ok(html.includes(">University of Tasmania</a>"));
  }
  for (const path of ["/universities", "/universities/stanford-university", "/changes/university-of-tasmania"]) {
    assert.equal(render(path), "");
  }
});
