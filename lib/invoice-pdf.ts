import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, rgb, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type { OrderRecord } from "@/models/order";
import type { Seller } from "./seller-fields";
import { deliveryName, deliveryCost } from "./delivery";
const navy = rgb(0.035, 0.12, 0.26),
  blue = rgb(0.15, 0.32, 0.56),
  ice = rgb(0.93, 0.96, 1),
  white = rgb(1, 1, 1);
const fa = (n: number) => n.toLocaleString("fa-IR");
const money = (n: number) => fa(n) + " تومان";
export async function makeInvoice(
  order: Pick<
    OrderRecord,
    "number" | "customer" | "billing" | "items" | "delivery" | "total"
  >,
  seller: Seller,
  date: Date,
  preview = false,
) {
  const doc = await PDFDocument.create();
  doc.setTitle("فاکتور فروش " + order.number);
  doc.setAuthor(seller.name);
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(
    await readFile(
      path.join(
        process.cwd(),
        "node_modules/vazirmatn/misc/Farsi-Digits/fonts/ttf/Vazirmatn-FD-Regular.ttf",
      ),
    ),
  );
  const logo = seller.logo ? await doc.embedPng(seller.logo) : null;
  const buyer = order.billing!;
  const issued = date.toLocaleDateString("fa-IR", { timeZone: "Asia/Tehran" });
  let page: PDFPage,
    y = 0;
  function text(
    value: string,
    right: number,
    baseline: number,
    size = 11,
    color = navy,
  ) {
    // Shape Persian separately so that numbers and Latin identifiers stay left-to-right.
    const pieces =
      value
        .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
        .replace(/٬/g, ",")
        .match(
          /[A-Za-z0-9۰-۹٠-٩+][A-Za-z0-9۰-۹٠-٩+.,٬٫/\-]*|[^A-Za-z0-9۰-۹٠-٩+]+/gu,
        ) ?? [];
    for (const piece of pieces) {
      const w = font.widthOfTextAtSize(piece, size);
      right -= w;
      page.drawText(piece, { x: right, y: baseline, font, size, color });
    }
  }
  function next() {
    page = doc.addPage([595, 842]);
    page.drawRectangle({ x: 32, y: 810, width: 531, height: 4, color: blue });
    text(preview ? "فاکتور فروش · نمونه" : "فاکتور فروش", 563, 777, 20);
    text("شماره فاکتور و سفارش   " + order.number, 563, 751);
    text("تاریخ صدور   " + issued, 563, 731);
    if (logo) {
      const dim = logo.scaleToFit(115, 60);
      page.drawImage(logo, { x: 34, y: 738, ...dim });
    }
    page.drawRectangle({ x: 32, y: 47, width: 531, height: 1, color: ice });
    text("صفحه " + fa(doc.getPageCount()), 563, 28, 10, blue);
    text(order.number, 145, 28, 10, blue);
    y = 714;
  }
  function room(height: number) {
    if (y - height < 60) next();
  }
  function band(title: string, amount = "", dark = false) {
    room(50);
    page.drawRectangle({
      x: 32,
      y: y - 26,
      width: 531,
      height: 26,
      color: dark ? navy : ice,
    });
    text(title, 552, y - 18, 12, dark ? white : blue);
    if (amount) text(amount, 176, y - 18, 11, dark ? white : blue);
    y -= 37;
  }
  function line(value: string, amount = "") {
    const max = amount ? 355 : 500;
    let row = "";
    function flush() {
      room(19);
      text(row.trim(), 552, y - 6);
      if (amount) {
        text(amount, 176, y - 6);
        amount = "";
      }
      row = "";
      y -= 19;
    }
    for (const word of value.trim().split(/\s+/)) {
      if (row && font.widthOfTextAtSize(row + " " + word, 11) > max) flush();
      if (row) row += " ";
      for (const c of word) {
        if (row.length > 38 && font.widthOfTextAtSize(row + c, 11) > max)
          flush();
        row += c;
      }
    }
    if (row) flush();
  }
  next();
  for (const [title, party, phone] of [
    ["فروشنده", seller, seller.phone],
    [
      buyer.kind === "company" ? "خریدار حقوقی" : "خریدار حقیقی",
      buyer,
      order.customer.phone,
    ],
  ] as const) {
    band(title);
    line(party.name + "   ·   تلفن " + phone);
    line(
      [
        "کد یا شناسه ملی " + party.nationalId,
        party.economicCode && "کد اقتصادی " + party.economicCode,
        party.registration && "شماره ثبت " + party.registration,
      ]
        .filter(Boolean)
        .join("   ·   "),
    );
    line(party.address + "   ·   کد پستی " + party.postalCode);
    y -= 5;
  }
  band("شرح کالا و خدمات", "مبلغ کل");
  order.items.forEach((item, i) => {
    room(45);
    line(fa(i + 1) + " ـ " + item.title, money(item.price));
    if (item.serviceFee)
      line("از این مبلغ بابت خدمات فایل و طراحی", money(item.serviceFee));
    const details = [
      item.runValue && "تیراژ " + item.runValue,
      item.quantity &&
        "هر عدد " +
          money((item.price - (item.serviceFee ?? 0)) / item.quantity),
      ...Object.entries(item.options).map(([k, v]) => k + " " + v),
    ].filter(Boolean);
    if (details.length) line(details.join("   ·   "));
    y -= 7;
  });
  room(104);
  line("جمع اقلام", money(order.items.reduce((sum, i) => sum + i.price, 0)));
  if (order.delivery)
    line(
      deliveryName(order.delivery),
      order.delivery.fee === null ? "پس‌کرایه" : deliveryCost(order.delivery),
    );
  y -= 5;
  band("مبلغ نهایی", money(order.total), true);
  return Buffer.from(await doc.save());
}

export function sampleInvoice(seller: Seller) {
  return makeInvoice(
    {
      number: "PREVIEW-001",
      customer: { name: "خریدار نمونه", phone: "۰۹۱۲۰۰۰۰۰۰۰" },
      billing: {
        kind: "individual",
        official: true,
        name: "خریدار نمونه",
        nationalId: "۰۰۰۰۰۰۰۰۰۰",
        address: "تهران، خیابان نمونه، پلاک ۱۰",
        postalCode: "۰۰۰۰۰۰۰۰۰۰",
      },
      items: [
        {
          title: "کارت ویزیت",
          slug: "card",
          sku: "sample",
          days: 2,
          runValue: "۱۰۰۰",
          options: { روکش: "مات", چاپ: "دورو" },
          price: 450000,
        },
      ],
      delivery: { method: "post", fee: 55000 },
      total: 505000,
    },
    seller,
    new Date(),
    true,
  );
}
