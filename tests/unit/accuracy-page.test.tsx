import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { AccuracyReportView } from "@/features/accuracy/accuracy-report";
import type { AccuracyReport } from "@/shared/accuracy";
import en from "../../messages/en.json";
import id from "../../messages/id.json";

// invented numbers that exist only in this test
const report: AccuracyReport = {
  model: "test-model",
  promptVersion: "p1",
  date: "2026-12-26",
  documents: { total: 4, synthetic: 4, digital: 1, image: 3 },
  fields: [
    { field: "total", digital: { correct: 1, printed: 1, extra: 0 }, image: { correct: 2, printed: 3, extra: 0 } },
    { field: "lineItems.quantity", digital: { correct: 0, printed: 0, extra: 0 }, image: { correct: 3, printed: 3, extra: 1 } },
  ],
  untouched: { digital: 1, image: 1 },
  wrongValues: { total: 2, flagged: 1 },
  perDocument: { medianMs: 1_500, slowestMs: 4_250, costUsd: 0.0014, inputTokens: 700, outputTokens: 470 },
  failures: [
    { key: "receipt-01", field: "total", expected: 1_000, got: 1_001, flagged: true },
    { key: "receipt-02", field: null, expected: null, got: null, flagged: true, reason: "UNREADABLE_DOCUMENT" },
  ],
};

it.each([["en", en], ["id", id]] as const)("shows every count behind the percentages in %s", (locale, messages) => {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Jakarta" onError={(error) => { throw error; }}>
      <AccuracyReportView report={report} />
    </NextIntlClientProvider>,
  );
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  for (const part of locale === "en" ? ["66.7% 2 of 3", "1 value not on the document", "Not on these documents", "$1.40", "1.5 seconds", "10.01", "The text could not be read"] : ["66,7% 2 dari 3", "$1,40", "1,5 detik", "10.01"]) expect(text).toContain(part);
});
