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
