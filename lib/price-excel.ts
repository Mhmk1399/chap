import { parseRange } from "./run-range";
import ExcelJS from "exceljs";
import { checkAmount, MAX_PRICE } from "./pricing";
import type { Adjustment } from "@/app/admin/price-editor";

type Rules = Record<string, Adjustment>;
type Grid = {
  slug: string;
  field: string;
  values: string[];
  columns: { field: string; value: string; key: string }[];
};
export type Draft = {
  rules: Rules;
  runs: Map<string, { base: string; rules: Rules }>;
};
const kinds = {
  unit: "هر عدد",
  order: "کل سفارش",
  fixed: "تومان",
  percent: "درصد",
  multiplier: "ضریب",
};
const labels = ({ slug, field, columns, values }: Grid) => [
  ["محصول", slug || "محصول جدید", field],
  [
    "تیراژ",
    values.some((v) => parseRange(v))
      ? values.every((v) => parseRange(v))
        ? "قیمت هر عدد (تومان)"
        : "بازه: هر عدد / ثابت: کل (تومان)"
      : "قیمت پایه (تومان)",
    ...columns.flatMap((c) => [c.field + " · " + c.value, "روش"]),
  ],
];
const sheetName = "قیمت‌ها";
function number(value: string | number) {
  const n = String(value)
    .trim()
    .replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16))
    .replace(/[٬,]/g, "")
    .replace(/٫/g, ".")
    .replace(/−/g, "-");
  return /^[+-]?(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(n) ? Number(n) : NaN;
}
export async function exportPrices(grid: Grid, draft: Draft) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet(sheetName, {
    views: [{ state: "frozen", xSplit: 2, ySplit: 3, rightToLeft: true }],
  });
  const cell = (value?: string) =>
    value?.trim()
      ? Number.isFinite(number(value))
        ? number(value)
        : value
      : null;
  sheet.addRows(labels(grid));
  for (const [i, name] of ["پیش‌فرض", ...grid.values].entries()) {
    const row = i ? draft.runs.get(name) : undefined;
    const rules = i ? row?.rules : draft.rules;
    const values = grid.columns.flatMap(({ key }) => {
      const r =
        rules?.[key] ??
        (i ? undefined : { kind: "fixed" as const, amount: "0" });
      return r ? [cell(r.amount), kinds[r.kind]] : [null, null];
    });
    const line = sheet.addRow([name, cell(row?.base), ...values]);
    for (let j = 0; j < grid.columns.length; j++)
      line.getCell(4 + j * 2).dataValidation = {
        type: "list",
        allowBlank: true,
        formulae: ['"تومان,هر عدد,کل سفارش,درصد,ضریب"'],
        showErrorMessage: true,
        error: "روش را از فهرست انتخاب کنید.",
      };
  }
  sheet.columns.forEach(
    (c, i) => (c.width = i === 0 ? 24 : i === 1 ? 25 : i % 2 ? 15 : 32),
  );
  sheet.eachRow((row, i) => {
    row.height = 28;
    row.eachCell({ includeEmpty: true }, (c, j) => {
      c.alignment = {
        horizontal: "center",
        vertical: "middle",
        wrapText: true,
      };
      c.font = {
        name: "Tahoma",
        bold: i <= 3 || j === 1,
        color: { argb: i < 3 ? "FFFFFFFF" : "FF091F42" },
      };
      c.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: {
          argb:
            i < 3
              ? "FF091F42"
              : i === 3 || j === 1
                ? "FFDCEBFF"
                : i % 2
                  ? "FFF1F6FC"
                  : "FFFFFFFF",
        },
      };
      if (i >= 3 && j === 2) c.numFmt = "#,##0";
    });
  });
  const help = book.addWorksheet("راهنما", { views: [{ rightToLeft: true }] });
  help.getColumn(1).width = 110;
  for (const text of [
    "نام محصول، عنوان ستون‌ها و ترتیب تیراژها را تغییر ندهید.",
    "برای بازه‌ها قیمت پایه و اثر ثابت گزینه‌ها به ازای هر عدد است. در تیراژ ثابت، مبلغ کل را وارد کنید.",
    "اگر مبلغ گزینه خالی باشد، از پیش‌فرض استفاده می‌شود. برای گزینه رایگان صفر وارد کنید.",
    "هر عدد در تعداد ضرب می‌شود. کل سفارش یک بار محاسبه می‌شود. تومان مطابق نوع تیراژ است.",
    "روش خالی از پیش‌فرض گرفته می‌شود. برای ده درصد عدد 10 و برای ضریب یک و نیم عدد 1.5 بنویسید.",
    "فقط عدد وارد کنید. برای فرمول‌ها ابتدا نتیجه را به صورت مقدار جای‌گذاری کنید.",
  ])
    help.addRow([text]).height = 26;
  return book.xlsx.writeBuffer();
}
export async function importPrices(
  grid: Grid,
  bytes: ArrayBuffer,
): Promise<Draft> {
  if (bytes.byteLength > 3000000)
    throw new Error("حجم فایل باید کمتر از ۳ مگابایت باشد.");
  const book = new ExcelJS.Workbook();
  try {
    await book.xlsx.load(bytes);
  } catch {
    throw new Error(
      "فایل اکسل قابل خواندن نیست. از خروجی همین جدول استفاده کنید.",
    );
  }
  const sheet = book.getWorksheet(sheetName);
  if (
    !sheet ||
    sheet.rowCount !== grid.values.length + 3 ||
    sheet.columnCount !== Math.max(3, 2 + grid.columns.length * 2)
  )
    throw new Error("ابعاد جدول یا نام برگه با محصول مطابقت ندارد.");
  function read(i: number, j: number) {
    const cell = sheet!.getCell(i, j),
      v = cell.value;
    if (v == null) return "";
    if (typeof v !== "string" && typeof v !== "number")
      throw new Error("فقط متن یا عدد ساده مجاز است · " + cell.address);
    return String(v).trim();
  }
  labels(grid).forEach((row, i) =>
    row.forEach((label, j) => {
      if (read(i + 1, j + 1) !== label)
        throw new Error("محصول یا ستون‌های فایل با این جدول مطابقت ندارند.");
    }),
  );
  const result: Draft = { rules: {}, runs: new Map() };
  ["پیش‌فرض", ...grid.values].forEach((name, index) => {
    const i = index + 3;
    if (read(i, 1) !== name)
      throw new Error("ترتیب یا نام تیراژها تغییر کرده است · ردیف " + i);
    const base = number(read(i, 2));
    if (
      index &&
      (!Number.isSafeInteger(base) ||
        base < 1 ||
        base * (parseRange(name)?.max ?? 1) > MAX_PRICE)
    )
      throw new Error("قیمت پایه نامعتبر است · " + name);
    if (!index && read(i, 2))
      throw new Error("خانه قیمت پایه ردیف پیش‌فرض باید خالی باشد.");
    const rules: Rules = {};
    grid.columns.forEach(({ key, field, value }, j) => {
      const raw = read(i, 3 + j * 2),
        method = read(i, 4 + j * 2);
      if (!raw && index) return;
      const kind = method
        ? (Object.keys(kinds) as Adjustment["kind"][]).find(
            (k) => kinds[k] === method,
          )
        : (result.rules[key]?.kind ?? "fixed");
      const amount = number(raw);
      try {
        if (!kind) throw new Error();
        checkAmount(kind, amount);
        rules[key] = { kind, amount: String(amount) };
      } catch {
        throw new Error(
          "مبلغ یا روش نامعتبر · " + [name, field, value].join(" · "),
        );
      }
    });
    if (index) result.runs.set(name, { base: String(base), rules });
    else result.rules = rules;
  });
  return result;
}
