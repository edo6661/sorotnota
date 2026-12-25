// the evaluation set: fixed rules, so the same 44 documents can be made again
const VENDORS = {
  id: {
    INVOICE: ["PT Cakra Senja Teknik", "CV Lumbung Kapas", "PT Mercu Embun Digital", "UD Tirta Kencana Fiktif", "PT Gema Rotan Nusa", "CV Sudut Aksara", "PT Bahtera Kopi Rekaan", "CV Langit Percetakan", "PT Ombak Pendingin", "UD Pilar Baja Contoh", "PT Selasar Katering"],
    RECEIPT: ["Warung Embun Pagi", "Toko Rimbun Jaya Fiktif", "Kedai Gerimis", "Apotek Kembang Contoh", "Depot Sumber Rekaan", "Bakmi Lentera", "Swalayan Pelangi Fiktif", "Kopi Tepi Sawah", "Bengkel Roda Contoh", "Toko Buku Halaman", "Soto Pak Rekaan"],
  },
  en: {
    INVOICE: ["Marrowfield Design LLC", "Tidewater Paper Co", "Juniper Vale Studio", "Ashgrove Cloud Services", "Pinebrook Catering Inc", "Lanternlight Media", "Oakhollow Repairs", "Silverfen Consulting", "Brackenridge Tools", "Wrenfield Print Shop", "Foxglove Logistics"],
    RECEIPT: ["Mossy Kettle Tea House", "Larkspur Grocery", "The Tin Lantern", "Hazel and Rye Bakery", "Riverbend Hardware", "Saltmarsh Diner", "Pebble Street Books", "Clover Lane Market", "Emberwood Pizza", "Thistledown Flowers", "Greywater Coffee"],
  },
};
// prices are major units
const ITEMS = {
  id: {
    INVOICE: [["Jasa desain kemasan", 1_750_000], ["Kabel jaringan 20 m", 185_000], ["Servis pompa air", 420_000], ["Cetak brosur A5", 1_250], ["Sewa genset harian", 975_000], ["Biji kopi arabika 1 kg", 164_500], ["Kursi rapat lipat", 312_000], ["Konsultasi sistem, per jam", 350_000], ["Paket makan siang", 38_500]],
    RECEIPT: [["Nasi goreng kampung", 27_000], ["Es teh manis", 6_000], ["Sabun cuci 800 ml", 21_900], ["Vitamin C 500 mg", 34_500], ["Mie ayam bakso", 24_000], ["Kopi susu gula aren", 19_000], ["Buku tulis 58 lembar", 5_750], ["Telur ayam 1 kg", 29_400], ["Tisu wajah", 13_250]],
  },
  en: {
    INVOICE: [["Logo redesign", 640], ["Monthly support plan", 129.99], ["Banner printing", 48.5], ["Site inspection", 215], ["Replacement filter", 17.25], ["Copy editing, per page", 6.8], ["Pallet delivery", 92.4], ["Security audit", 1180], ["Lunch boxes", 11.75]],
    RECEIPT: [["Earl Grey pot", 5.25], ["Sourdough loaf", 7.5], ["Wood screws 50 pcs", 4.89], ["Lemon tart", 6.4], ["Orange juice", 3.95], ["Notebook A5", 8.99], ["Bunch of tulips", 12], ["Margherita pizza", 14.5], ["Oat milk 1 L", 4.35]],
  },
};
const DATES = ["2026-09-14", "2026-09-27", "2026-10-13", "2026-10-22", "2026-10-30", "2026-11-15", "2026-11-19", "2026-11-28", "2026-12-14", "2026-12-17", "2026-12-23"];
const STYLES = { id: ["long", "slash", "short", "dash"], en: ["long", "us", "iso", "short"] };
const pad = (value, length = 2) => String(value).padStart(length, "0");

function make(type, index) {
  const language = index % 2 === 0 ? "id" : "en";
  const invoice = type === "INVOICE";
  const [currency, scale] = language === "id" ? ["IDR", 100] : ["USD", 100];
  const turn = Math.floor(index / 2);
  // 10 digital invoices, then scans and photos in turn
  const capture = invoice && index < 10 ? "digital" : index % 4 < 2 ? "photo" : "scan";
  const pool = ITEMS[language][type];
  const count = index === 4 || index === 5 ? 34 : 1 + ((index * 3) % (invoice ? 5 : 7));
  const items = Array.from({ length: count }, (_, row) => {
    const [name, price] = pool[(index + row * 2) % pool.length];
    const amount = count > pool.length ? price + (row % 7) * (language === "id" ? 500 : 1) : price;
    return [count > pool.length ? `${name} #${row + 1}` : name, 1 + ((index + row * 3) % 6), Math.round(amount * scale)];
  });
  if (index === 8) items[0][1] = 2.5;
  const subtotal = items.reduce((sum, [, quantity, price]) => sum + Math.round(quantity * price), 0);
  const step = language === "id" ? 100 : 1;
  const share = (percent, base = subtotal) => Math.round((base * percent) / 100 / step) * step;
  const discount = index % 5 === 3 ? share(10) : undefined;
  const service = !invoice && index % 6 === 2 ? share(5) : undefined;
  const taxIncluded = !invoice && index % 7 === 6;
  const tax = taxIncluded || index % 8 === 7 ? undefined : share(language === "id" ? 11 : 8, subtotal - (discount ?? 0) + (service ?? 0));
  const ambiguousDate = index === 12 || index === 13;
  const date = ambiguousDate ? "2026-07-05" : DATES[(index * 3) % DATES.length];
  const spec = {
    key: `${invoice ? "invoice" : "receipt"}-${pad(index + 1)}`, type, capture, language, currency, ambiguousDate, date,
    dateStyle: ambiguousDate ? "slash" : STYLES[language][turn % 4],
    layout: invoice ? ["classic", "letter", "block"][index % 3] : ["till", "cafe"][turn % 2],
    vendor: VENDORS[language][type][turn], address: language === "id" ? `Jl. Contoh ${index + 3}, Kota Fiktif` : `${index + 10} Sample Road, Exampleton`,
    customer: language === "id" ? "PT Pelanggan Rekaan" : "Example Customer Ltd",
    number: invoice ? `${language === "id" ? "INV/2026" : "BL-26"}${language === "id" ? "/" : "-"}${pad(index * 37 + 11, 4)}` : `TRX-${pad(index * 911 + 204, 5)}`,
    items, tax, discount, service, taxIncluded,
  };
  if (invoice && index % 4 !== 1) spec.due = `2027-01-${pad(13 + (index % 15))}`;
  if (index === 9) spec.total = subtotal + (tax ?? 0) - (discount ?? 0) + 10 * scale;
  if (language === "id" && index % 3 === 0) spec.format = { cents: true };
  // no currency next to the amounts, as on most Indonesian receipts
  else if (language === "id" && !invoice) spec.format = { symbol: false };
  if (!invoice) spec.time = `${pad(8 + (index % 12))}:${pad((index * 7) % 60)}`;
  if (taxIncluded) spec.note = language === "id" ? "Harga sudah termasuk PPN" : "Tax included in all prices";
  return spec;
}

export const DATASET = [...Array.from({ length: 22 }, (_, index) => make("INVOICE", index)), ...Array.from({ length: 22 }, (_, index) => make("RECEIPT", index))];
