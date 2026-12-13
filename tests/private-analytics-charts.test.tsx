import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DashboardLineChart } from "../apps/web/components/private-analytics-charts";

(globalThis as typeof globalThis & { React: typeof React }).React = React;

function chart(labels: string[], values: number[]) {
  return renderToStaticMarkup(
    <DashboardLineChart emptyLabel="No data" labels={labels} series={[
      { color: "red", key: "visitors", label: "Visitors", values }
    ]} />
  );
}

test("a single nonzero bucket renders a visible point", () => {
  const html = chart(["12-01"], [5]);
  assert.match(html, /<circle cx="18" cy="28" r="3" style="fill:red"><\/circle>/);
  assert.doesNotMatch(html, /<path/);
});

test("a single zero bucket renders a visible point on the baseline", () => {
  assert.match(chart(["12-01"], [0]), /<circle cx="18" cy="196" r="3"/);
});

test("multiple buckets retain the line", () => {
  const html = chart(["12-01", "12-02"], [0, 5]);
  assert.match(html, /<path d="M18\.00,196\.00 L628\.00,28\.00"/);
  assert.doesNotMatch(html, /<circle/);
});

test("no buckets show the empty state", () => {
  const html = chart([], []);
  assert.match(html, /No data/);
  assert.doesNotMatch(html, /<svg/);
});
