import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/app/globals.css", "utf8");

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThan(-1);
  const body = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/--([a-z-]+): ([^;]+);/g)].map((match) => [match[1]!, match[2]!]));
}

const light = block("\n:root");
const darkSystem = block(":root:not([data-theme])");
const darkChosen = block('\n[data-theme="dark"]');

function luminance(color: string): number {
  const [L, C, H] = color.match(/oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)/)!.slice(1).map(Number) as [number, number, number];
  const a = C * Math.cos((H * Math.PI) / 180);
  const b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  const [red, green, blue] = rgb.map((channel) => Math.min(1, Math.max(0, channel))) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

const TEXT: [string, string][] = [
  ...["ink", "muted", "stop", "warn", "ok"].flatMap((text): [string, string][] => [[text, "desk"], [text, "panel"]]),
  ["ink", "well"],
  ["muted", "well"],
  ...["stop", "warn", "ok"].flatMap((status): [string, string][] => [[status, `${status}-tint`], ["ink", `${status}-tint`], ["muted", `${status}-tint`]]),
  ["action-ink", "action"],
  ["action-ink", "action-hover"],
  ["panel", "stop"],
  ["source-ink", "source"],
];
const CONTROLS: [string, string][] = [["control", "panel"], ["control", "desk"], ["control", "well"], ["source-edge", "paper"]];

describe("color tokens", () => {
  it("keeps the two dark blocks identical", () => {
    expect(darkSystem).toEqual(darkChosen);
  });

  it.each([
    ["light", light],
    ["dark", { ...light, ...darkChosen }],
  ])("meets WCAG AA in %s", (_, theme) => {
    for (const [text, ground] of TEXT) expect(contrast(theme[text]!, theme[ground]!), `${text} on ${ground}`).toBeGreaterThanOrEqual(4.5);
    for (const [line, ground] of CONTROLS) expect(contrast(theme[line]!, theme[ground]!), `${line} on ${ground}`).toBeGreaterThanOrEqual(3);
  });
});
