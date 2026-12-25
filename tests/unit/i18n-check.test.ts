import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";
import { checkI18n } from "../../scripts/i18n-check.mjs";

let root = "";
afterEach(() => rmSync(root, { recursive: true, force: true }));

function project(page: string, en: object, id: object) {
  root = mkdtempSync(path.join(tmpdir(), "i18n-"));
  mkdirSync(path.join(root, "messages"));
  mkdirSync(path.join(root, "src"));
  writeFileSync(path.join(root, "messages/en.json"), JSON.stringify(en));
  writeFileSync(path.join(root, "messages/id.json"), JSON.stringify(id));
  writeFileSync(path.join(root, "src/page.tsx"), page);
  return checkI18n(root).problems.join("\n");
}

const page = (body: string) => `export function Page() { const t = useTranslations("a"); return ${body}; }`;

it("accepts matching messages and translated text", () => {
  expect(project(page('<p title={t("b")}>{t(`c.${x}`)} · 12</p>'), { a: { b: "Hi {n}", c: { d: "D" } } }, { a: { b: "Hai {n}", c: { d: "D" } } })).toBe("");
});

it("reports a key missing in one language or with different arguments", () => {
  const problems = project(page('<p>{t("b")}</p>'), { a: { b: "Hi {name}", c: "C" } }, { a: { b: "Hai {nama}" } });
  expect(problems).toContain('id.json is missing "a.c"');
  expect(problems).toContain('"a.b" uses different arguments');
});

it("reports a key used in code but missing everywhere", () => {
  expect(project(page('<p>{t("gone")}{t(`x.${y}`)}</p>'), {}, {})).toMatch(/missing key "a\.gone"[\s\S]*missing key "a\.x\.\*"/);
});

it("reports hardcoded text and attributes", () => {
  const problems = project(page('<button aria-label="Close it">Save now</button>'), {}, {});
  expect(problems).toContain('hardcoded aria-label "Close it"');
  expect(problems).toContain('hardcoded text "Save now"');
});

it("reports hardcoded text inside conditions", () => {
  const problems = project(page('<p title={x ? "Open" : t("b")}>{x ? "Saving" : "Saved"}{y && "Done"}{x === "idle" ? 1 : 2}</p>'), { a: { b: "B" } }, { a: { b: "B" } });
  for (const text of ["Open", "Saving", "Saved", "Done"]) expect(problems).toContain(`"${text}"`);
  expect(problems).not.toContain("idle");
});
