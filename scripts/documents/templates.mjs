// fictional documents as HTML; every amount is an integer in 1/100 units
const MONTHS = {
  id: ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};
const LABELS = {
  id: { invoice: "FAKTUR", number: "No. Faktur", date: "Tanggal", due: "Jatuh Tempo", to: "Kepada", item: "Uraian", quantity: "Jml", price: "Harga", amount: "Jumlah", subtotal: "Subtotal", discount: "Diskon", service: "Biaya Layanan", tax: "PPN", total: "TOTAL", receipt: "No. Struk", thanks: "Terima kasih atas kunjungan Anda" },
  en: { invoice: "INVOICE", number: "Invoice No", date: "Date", due: "Due Date", to: "Bill to", item: "Description", quantity: "Qty", price: "Price", amount: "Amount", subtotal: "Subtotal", discount: "Discount", service: "Service Charge", tax: "Tax", total: "TOTAL", receipt: "Receipt No", thanks: "Thank you for your visit" },
};

export function formatDate(iso, style, language) {
  const [year, month, day] = iso.split("-");
  const name = MONTHS[language][Number(month) - 1];
  return {
    long: language === "id" ? `${Number(day)} ${name} ${year}` : `${name} ${Number(day)}, ${year}`,
    short: `${Number(day)} ${name.slice(0, 3)} ${year}`,
    slash: `${day}/${month}/${year}`,
    dash: `${day}-${month}-${year}`,
    us: `${month}/${day}/${year}`,
    iso,
  }[style];
}

const group = (digits, separator) => digits.replace(/\B(?=(\d{3})+$)/g, separator);
export function formatAmount(minor, { currency, symbol = true, cents = currency === "USD" }) {
  const sign = minor < 0 ? "-" : "";
  const units = String(Math.trunc(Math.abs(minor) / 100));
  const rest = String(Math.abs(minor) % 100).padStart(2, "0");
  if (currency === "IDR") return `${sign}${symbol ? "Rp " : ""}${group(units, ".")}${cents ? `,${rest}` : ""}`;
  return `${sign}${symbol ? "$" : ""}${group(units, ",")}${cents ? `.${rest}` : ""}`;
}

// what a person would read on the document; `printed` changes only what is shown
export function truthOf(document) {
  const lineItems = document.items.map(([description, quantity, unitPrice]) => ({ description, quantity: String(quantity), unitPrice, lineTotal: Math.round(quantity * unitPrice) }));
  const subtotal = lineItems.reduce((sum, line) => sum + line.lineTotal, 0);
  const { discount = null, tax = null, service: serviceCharge = null, taxIncluded = false } = document;
  const total = document.total ?? subtotal - (discount ?? 0) + (taxIncluded ? 0 : (tax ?? 0)) + (serviceCharge ?? 0);
  return {
    documentType: document.type,
    vendor: document.vendor,
    documentNumber: document.number,
    // null when the print can be read two ways or shows no date
    issueDate: document.ambiguousDate ? null : (document.date ?? null),
    dueDate: document.due ?? null,
    // some receipts never name their currency; a person still knows it
    currency: document.currency,
    subtotal, discount, tax, serviceCharge, total, taxIncluded,
    lineItems,
  };
}

const escape = (text) => String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;");

function amounts(document) {
  const truth = truthOf(document);
  const label = { ...LABELS[document.language], ...document.labels };
  const show = (minor) => formatAmount(minor, { currency: document.currency, ...document.format });
  const rows = [[label.subtotal, truth.subtotal], [label.discount, truth.discount === null ? null : -truth.discount], [label.service, truth.serviceCharge], [label.tax, truth.tax]]
    .filter(([, value]) => value !== null)
    .map(([name, value]) => `<div class="sum"><span>${escape(name)}</span><span>${show(value)}</span></div>`);
  return { truth, label, show, rows: `${rows.join("")}<div class="sum total"><span>${label.total}</span><span>${show(truth.total)}</span></div>` };
}

const INVOICE_LAYOUTS = {
  classic: "body{font:14px Arial}h1{font-size:22px;margin:0}.head{display:flex;justify-content:space-between;border-bottom:2px solid #222;padding-bottom:14px}.kind{font-size:26px;letter-spacing:2px}",
  letter: "body{font:14px Georgia,serif}h1{font-size:28px;margin:0;font-weight:normal}.head{display:block;text-align:center;padding-bottom:10px}.kind{margin-top:12px;font-size:16px}th{border-top:1px solid #222}",
  block: "body{font:13px Verdana,sans-serif}h1{font-size:19px;margin:0}.head{display:flex;flex-direction:row-reverse;justify-content:space-between;background:#e9eef0;padding:18px}.kind{font-size:19px;font-weight:bold}th{background:#e9eef0}",
};

function invoice(document) {
  const { truth, label, show, rows } = amounts(document);
  const date = (iso) => formatDate(iso, document.dateStyle ?? "long", document.language);
  const facts = [[label.number, truth.documentNumber], [label.date, document.date && date(document.date)], [label.due, document.due && date(document.due)]].filter(([, value]) => value);
  const lines = truth.lineItems.map((line) => `<tr><td>${escape(line.description)}<td>${line.quantity.replace(".", document.language === "id" ? "," : ".")}<td>${show(line.unitPrice)}<td>${show(line.lineTotal)}`);
  return {
    width: 794,
    html: `<style>${INVOICE_LAYOUTS[document.layout ?? "classic"]}main{padding:52px 56px}p{line-height:1.5;margin:12px 0}table{width:100%;border-collapse:collapse;margin:22px 0}th,td{text-align:left;padding:8px 6px;border-bottom:1px solid #aaa}tr{break-inside:avoid}td:nth-child(n+2),th:nth-child(n+2){text-align:right;white-space:nowrap}.sums{margin-left:54%;break-inside:avoid}.sum{display:flex;justify-content:space-between;padding:4px 6px}.total{border-top:2px solid #222;font-weight:bold;font-size:16px}.facts{display:grid;grid-template-columns:120px 1fr;row-gap:4px;margin:18px 0}small{font-size:12px}</style>
      <div class="head"><div><h1>${escape(document.vendor)}</h1><p>${escape(document.address ?? "")}</p></div><div class="kind">${label.invoice}</div></div>
      <div class="facts">${facts.map(([name, value]) => `<span>${escape(name)}</span><span>${escape(value)}</span>`).join("")}</div>
      <p>${label.to}:<br>${escape(document.customer ?? "")}</p>
      <table><thead><tr><th>${label.item}<th>${label.quantity}<th>${label.price}<th>${label.amount}</thead><tbody>${lines.join("")}</table>
      <div class="sums">${rows}</div>${document.note ? `<p><small>${escape(document.note)}</small></p>` : ""}`,
  };
}

const RECEIPT_LAYOUTS = {
  till: "body{font:15px 'Courier New',monospace;font-weight:600}h1{font-size:19px}",
  cafe: "body{font:15px 'Trebuchet MS',sans-serif}h1{font-size:23px}",
};

function receipt(document) {
  const { truth, label, show, rows } = amounts(document);
  const date = document.date ? `${formatDate(document.date, document.dateStyle ?? "dash", document.language)}${document.time ? ` ${document.time}` : ""}` : "";
  const lines = truth.lineItems.map((line) => `<div class="sum"><span>${escape(line.description)}</span></div><div class="sum"><span class="in">${line.quantity} x ${show(line.unitPrice)}</span><span>${show(line.lineTotal)}</span></div>`);
  return {
    width: 400,
    html: `<style>${RECEIPT_LAYOUTS[document.layout ?? "till"]}main{padding:30px 26px 40px}h1{text-align:center;margin:0 0 4px}.center{text-align:center}p{margin:6px 0;line-height:1.35}.rule{border-top:1px dashed #333;margin:12px 0}.sum{display:flex;justify-content:space-between;padding:2px 0}.in{padding-left:14px}.total{font-weight:bold;font-size:18px;padding:6px 0}</style>
      <h1>${escape(document.vendor)}</h1><p class="center">${escape(document.address ?? "")}</p><div class="rule"></div>
      <p>${label.receipt}: ${escape(document.number)}${date ? `<br>${label.date}: ${date}` : ""}</p><div class="rule"></div>
      ${lines.join("")}<div class="rule"></div>${rows}<div class="rule"></div>
      ${document.note ? `<p class="center">${escape(document.note)}</p>` : ""}<p class="center">${label.thanks}</p>`,
  };
}

export const htmlOf = (document) => (document.type === "INVOICE" ? invoice(document) : receipt(document));
