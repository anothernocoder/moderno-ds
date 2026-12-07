import { describe, expect, it } from "vitest";
import {
  areaChartNodes,
  barChartNodes,
  barListNodes,
  buildAreaChart,
  buildBarChart,
  buildLineChart,
  buildScatterChart,
  buildSparkChart,
  chartNodeToSvg,
  donutChartNodes,
  domainFromValues,
  lineChartNodes,
  niceLinearDomain,
  scatterChartNodes,
  sparkChartNodes,
} from "../src/index.js";

const MIXED_POINTS = [
  { x: 0, y: 10 },
  { x: 1, y: Number.NaN },
  { x: 2, y: Number.POSITIVE_INFINITY },
  { x: Number.NaN, y: 15 },
  { x: Number.NEGATIVE_INFINITY, y: 20 },
  { x: 4, y: 30 },
];

const ALL_NON_FINITE_POINTS = [
  { x: Number.NaN, y: Number.NaN },
  { x: 1, y: Number.POSITIVE_INFINITY },
  { x: Number.NEGATIVE_INFINITY, y: 2 },
];

const CHARTS: { name: string; renderMixed: () => string; renderAllBad: () => string }[] = [
  {
    name: "line",
    renderMixed: () =>
      chartNodeToSvg(
        lineChartNodes({ width: 200, height: 120, series: [{ points: MIXED_POINTS }] }),
      ),
    renderAllBad: () =>
      chartNodeToSvg(
        lineChartNodes({ width: 200, height: 120, series: [{ points: ALL_NON_FINITE_POINTS }] }),
      ),
  },
  {
    name: "area",
    renderMixed: () =>
      chartNodeToSvg(
        areaChartNodes({ width: 200, height: 120, series: [{ points: MIXED_POINTS }] }),
      ),
    renderAllBad: () =>
      chartNodeToSvg(
        areaChartNodes({ width: 200, height: 120, series: [{ points: ALL_NON_FINITE_POINTS }] }),
      ),
  },
  {
    name: "scatter",
    renderMixed: () =>
      chartNodeToSvg(
        scatterChartNodes({ width: 200, height: 120, series: [{ points: MIXED_POINTS }] }),
      ),
    renderAllBad: () =>
      chartNodeToSvg(
        scatterChartNodes({
          width: 200,
          height: 120,
          series: [{ points: ALL_NON_FINITE_POINTS }],
        }),
      ),
  },
  {
    name: "bar",
    renderMixed: () =>
      chartNodeToSvg(
        barChartNodes({
          width: 200,
          height: 120,
          categories: ["a", "b", "c", "d", "e"],
          series: [
            {
              values: [10, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 30],
            },
          ],
        }),
      ),
    renderAllBad: () =>
      chartNodeToSvg(
        barChartNodes({
          width: 200,
          height: 120,
          categories: ["a", "b"],
          series: [{ values: [Number.NaN, Number.POSITIVE_INFINITY] }],
        }),
      ),
  },
  {
    name: "spark",
    renderMixed: () =>
      chartNodeToSvg(sparkChartNodes({ points: MIXED_POINTS, area: true, showLastPoint: true })),
    renderAllBad: () =>
      chartNodeToSvg(
        sparkChartNodes({ points: ALL_NON_FINITE_POINTS, area: true, showLastPoint: true }),
      ),
  },
  {
    name: "donut",
    renderMixed: () =>
      chartNodeToSvg(
        donutChartNodes({
          width: 120,
          height: 120,
          data: [
            { name: "a", value: 10 },
            { name: "b", value: Number.NaN },
            { name: "c", value: Number.POSITIVE_INFINITY },
            { name: "d", value: 30 },
          ],
        }),
      ),
    renderAllBad: () =>
      chartNodeToSvg(
        donutChartNodes({
          width: 120,
          height: 120,
          data: [
            { name: "a", value: Number.NaN },
            { name: "b", value: Number.POSITIVE_INFINITY },
          ],
        }),
      ),
  },
  {
    name: "bar-list",
    renderMixed: () =>
      chartNodeToSvg(
        barListNodes({
          width: 240,
          data: [
            { name: "a", value: 10 },
            { name: "b", value: Number.NaN },
            { name: "c", value: Number.POSITIVE_INFINITY },
            { name: "d", value: 30 },
          ],
        }),
      ),
    renderAllBad: () =>
      chartNodeToSvg(
        barListNodes({
          width: 240,
          data: [
            { name: "a", value: Number.NaN },
            { name: "b", value: Number.POSITIVE_INFINITY },
          ],
        }),
      ),
  },
];

describe("charts-core finite-value invariant (all 7 charts)", () => {
  it.each(CHARTS)(
    "$name never emits NaN or Infinity into SVG for mixed data",
    ({ renderMixed }) => {
      const svg = renderMixed();
      expect(svg).not.toMatch(/NaN|Infinity/);
    },
  );

  it.each(CHARTS)(
    "$name never emits NaN or Infinity into SVG when every value is non-finite",
    ({ renderAllBad }) => {
      const svg = renderAllBad();
      expect(svg).not.toMatch(/NaN|Infinity/);
    },
  );

  it("domain helpers ignore NaN and ±Infinity and fall back to [0, 1]", () => {
    expect(niceLinearDomain([Number.NaN, Number.POSITIVE_INFINITY, 10, 20])).toEqual([0, 20]);
    expect(niceLinearDomain([Number.NaN, Number.NEGATIVE_INFINITY])).toEqual([0, 1]);
    expect(domainFromValues([Number.NaN, Number.POSITIVE_INFINITY, 2, 8])).toEqual([2, 8]);
    expect(domainFromValues([Number.NaN, Number.POSITIVE_INFINITY])).toEqual([0, 1]);
  });

  it("preserves finite points in line, area, scatter and spark charts", () => {
    const line = buildLineChart({ width: 200, height: 120, series: [{ points: MIXED_POINTS }] });
    expect(line.series[0]!.points).toHaveLength(2);
    expect(line.series[0]!.path).not.toBe("");

    const area = buildAreaChart({ width: 200, height: 120, series: [{ points: MIXED_POINTS }] });
    expect(area.series[0]!.points).toHaveLength(2);
    expect(area.series[0]!.area).not.toBe("");

    const scatter = buildScatterChart({
      width: 200,
      height: 120,
      series: [{ points: MIXED_POINTS }],
    });
    expect(scatter.series[0]!.points).toHaveLength(2);

    const spark = buildSparkChart({ points: MIXED_POINTS, area: true, showLastPoint: true });
    expect(spark.points).toHaveLength(2);
    expect(spark.marker).toBeDefined();
    expect(Number.isFinite(spark.marker!.cx)).toBe(true);
    expect(Number.isFinite(spark.marker!.cy)).toBe(true);
  });

  it("draws 0-height bars at the baseline for non-finite bar values and keeps finite bars intact", () => {
    const model = buildBarChart({
      width: 200,
      height: 120,
      categories: ["a", "b", "c"],
      series: [{ values: [10, Number.NaN, Number.POSITIVE_INFINITY] }],
    });
    const [finiteBar, nanBar, infBar] = model.series[0]!.bars;
    expect(finiteBar!.height).toBeGreaterThan(0);
    expect(nanBar!.height).toBe(0);
    expect(nanBar!.y).toBe(model.baseline);
    expect(infBar!.height).toBe(0);
    expect(infBar!.y).toBe(model.baseline);
  });
});
