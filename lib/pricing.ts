import { parseRange, runNumber, validateRunValues } from "./run-range";
import { quantityField, quantityName } from "./print-quantity";
import type {
  OptionField,
  PriceRule,
  Pricing,
  Product,
  Variant,
} from "./types";

export const MAX_PRICE = 1_000_000_000_000;
export function checkAmount(kind: PriceRule["kind"], amount: number) {
  if (!Number.isFinite(amount)) throw new Error("مقدار اثر قیمت را وارد کنید.");
  if (kind === "fixed" || kind === "unit" || kind === "order") {
    if (!Number.isSafeInteger(amount) || Math.abs(amount) > MAX_PRICE)
      throw new Error("مبلغ ثابت باید عدد صحیح به تومان باشد.");
    return;
  }
  if (kind !== "percent" && kind !== "multiplier")
    throw new Error("نوع تغییر قیمت نامعتبر است.");
  if (Math.abs(amount) > 1_000_000 || Math.round(amount * 100) / 100 !== amount)
    throw new Error("درصد و ضریب را با حداکثر دو رقم اعشار وارد کنید.");
  if (kind === "multiplier" && amount <= 0)
    throw new Error("ضریب باید بزرگ‌تر از صفر باشد.");
}

function checkBase(base: unknown): asserts base is number {
  if (
    typeof base !== "number" ||
    !Number.isSafeInteger(base) ||
    base < 0 ||
    base > MAX_PRICE
  )
    throw new Error("قیمت پایه را به تومان و بدون اعشار وارد کنید.");
}

export function validatePricing(raw: unknown, fields: OptionField[]): Pricing {
  if (
    !raw ||
    typeof raw !== "object" ||
    !("base" in raw) ||
    !("rules" in raw) ||
    !Array.isArray(raw.rules)
  )
    throw new Error("ساختار قیمت‌گذاری نامعتبر است.");
  checkBase(raw.base);
  const quantities = quantityField(fields)?.values ?? [];
  if (quantities.some((v) => parseRange(v))) {
    validateRunValues(quantities);
    if (!("runs" in raw) || !Array.isArray(raw.runs))
      throw new Error("برای تیراژ بازه‌ای، قیمت هر عدد را وارد کنید.");
  }
  if ("runs" in raw && raw.runs !== undefined) {
    const field = quantityField(fields);
    if (
      !field ||
      !("runField" in raw) ||
      raw.runField !== field.name ||
      !Array.isArray(raw.runs) ||
      raw.runs.length !== field.values.length
    )
      throw new Error("برای هر تیراژ یک قیمت پایه وارد کنید.");
    const other = fields.filter((f) => f !== field);
    const shared = validatePricing({ base: 0, rules: raw.rules }, other);
    const remaining = new Set(field.values);
    const runs = raw.runs.map((r) => {
      if (
        !r ||
        !remaining.delete(r.value) ||
        !Number.isSafeInteger(r.base) ||
        r.base < 1
      )
        throw new Error("قیمت پایه هر تیراژ باید عدد صحیح و مثبت باشد.");
      const band = parseRange(r.value);
      if (band && r.base * band.max > MAX_PRICE)
        throw new Error("مبلغ پایه در انتهای بازه بیش از حد مجاز است.");
      return {
        value: r.value,
        ...validatePricing({ base: r.base, rules: r.rules }, other),
      };
    });
    return { ...shared, runField: field.name, runs };
  }
  const remaining = new Map(fields.map((f) => [f.name, new Set(f.values)]));
  const rules = raw.rules.map((rule): PriceRule => {
    if (
      !rule ||
      typeof rule !== "object" ||
      !remaining.get(rule.field)?.delete(rule.value)
    )
      throw new Error("قانون قیمت تکراری است یا گزینهٔ آن وجود ندارد.");
    const { field, value, kind, amount } = rule;
    checkAmount(kind, amount);
    return { field, value, kind, amount };
  });
  return { base: raw.base, rules };
}

// Use scaled integers for percentages and multipliers, then round ONCE to toman.
export function runPricing(
  pricing: Pricing,
  run: NonNullable<Pricing["runs"]>[number],
) {
  const keys = new Set(
    run.rules.map((r) => JSON.stringify([r.field, r.value])),
  );
  return {
    base: run.base,
    rules: [
      ...pricing.rules.filter(
        (r) => !keys.has(JSON.stringify([r.field, r.value])),
      ),
      ...run.rules,
    ],
  };
}
type Quote = { price: number; flatFee?: number };
export function compilePricing(pricing: Pricing) {
  const quote = compileQuote(pricing);
  return (options: Record<string, string>) => quote(options).price;
}
export function compileQuote(
  pricing: Pricing,
): (options: Record<string, string>) => Quote {
  if (pricing.runs && pricing.runField) {
    const name = pricing.runField;
    const quotes = new Map(
      pricing.runs.map((run) => [
        run.value,
        compileRate(runPricing(pricing, run), name),
      ]),
    );
    return (options) => {
      const calculate = quotes.get(options[name]);
      if (!calculate) throw new Error("قیمت تیراژ مشخص نیست.");
      return calculate(options);
    };
  }
  return compileRate(pricing);
}
function compileRate(pricing: Pricing, runName?: string, lines?: CostLine[]) {
  checkBase(pricing.base);
  const index = new Map<string, Map<string, PriceRule>>();
  for (const rule of pricing.rules) {
    checkAmount(rule.kind, rule.amount);
    const values = index.get(rule.field) ?? new Map<string, PriceRule>();
    if (values.has(rule.value)) throw new Error("قانون قیمت تکراری است.");
    values.set(rule.value, rule);
    index.set(rule.field, values);
  }
  return (options: Record<string, string>) => {
    const name = runName ?? quantityName(Object.keys(options));
    const label = name ? options[name] : "";
    const band = parseRange(label);
    let once = 0n;

    let subtotal = BigInt(pricing.base),
      percent = 10000n,
      scale = 1n,
      divisor = 10000n;
    const selected = Object.entries(options).flatMap(([field, value]) => {
      const rule = index.get(field)?.get(value);
      return rule ? [rule] : [];
    });
    if (lines) selected.sort((a, b) => phase(a.kind) - phase(b.kind));
    const rounded = () => (subtotal * percent * scale + divisor / 2n) / divisor;
    for (const rule of selected) {
      const before = lines ? rounded() + once : 0n;
      if (rule.kind === "fixed") subtotal += BigInt(rule.amount);
      else if (rule.kind === "order") once += BigInt(rule.amount);
      else if (rule.kind === "unit") {
        const quantity = band || !name ? 1 : runNumber(label);
        if (!quantity)
          throw new Error("برای هزینه هر عدد، تیراژ عددی وارد کنید.");
        subtotal += BigInt(rule.amount) * BigInt(quantity);
      } else if (rule.kind === "percent")
        percent += BigInt(Math.round(rule.amount * 100));
      else {
        scale *= BigInt(Math.round(rule.amount * 100));
        divisor *= 100n;
      }
      if (lines)
        lines.push({ ...rule, delta: Number(rounded() + once - before) });
    }
    const total = rounded();
    if (
      subtotal < 0n ||
      percent <= 0n ||
      total < 1n ||
      total > BigInt(MAX_PRICE)
    )
      throw new Error(
        "قیمت نهایی هر ترکیب باید بین ۱ و ۱٬۰۰۰٬۰۰۰٬۰۰۰٬۰۰۰ تومان باشد.",
      );
    const price = total * BigInt(band?.min ?? 1) + once;
    if (price < 1n || total * BigInt(band?.max ?? 1) + once > BigInt(MAX_PRICE))
      throw new Error("قیمت نهایی با هزینه سفارش خارج از محدوده مجاز است.");
    return {
      price: Number(price),
      ...(band && once ? { flatFee: Number(once) } : {}),
    };
  };
}

export function calculatePrice(
  pricing: Pricing,
  options: Record<string, string>,
) {
  return compilePricing(pricing)(options);
}

// Share only the effective options available on active variants of this run.
export function publicRates(
  pricing: Pricing,
  product: Product,
): NonNullable<Product["costRates"]> {
  const groups = new Map<string | undefined, Set<string>>();
  const key = (field: string, value: string) => JSON.stringify([field, value]);
  for (const variant of product.variants) {
    if (variant.active === false) continue;
    const name = pricing.runField
      ? variant.options[pricing.runField]
      : undefined;
    const values = groups.get(name) ?? new Set<string>();
    for (const [field, value] of Object.entries(variant.options))
      values.add(key(field, value));
    groups.set(name, values);
  }
  return [...groups].flatMap(([run, values]) => {
    const tier = pricing.runs?.find((r) => r.value === run);
    if (run !== undefined && !tier) return [];
    const effective = tier ? runPricing(pricing, tier) : pricing;
    return [
      {
        run,
        base: effective.base,
        rules: effective.rules.filter((r) => values.has(key(r.field, r.value))),
      },
    ];
  });
}
type CostLine = PriceRule & { delta: number };
function phase(kind: PriceRule["kind"]) {
  return kind === "order"
    ? 3
    : kind === "multiplier"
      ? 2
      : kind === "percent"
        ? 1
        : 0;
}
// Rounded cumulative differences allocate rounding to the relevant row without
// rounding the intermediate values used by the quote itself.
export function costBreakdown(
  product: Product,
  row: Variant,
  quantity: number,
  total: number,
) {
  const name = quantityName(Object.keys(row.options));
  const label = name ? row.options[name] : "";
  const rate = product.costRates?.find(
    (r) => r.run === undefined || r.run === label,
  );
  if (!rate) return null;
  const band = parseRange(label);
  const n = band ? quantity : runNumber(label) || 1;
  const factor = band ? n : 1;
  const lines: CostLine[] = [];
  try {
    const quote = compileRate(rate, name, lines)(row.options);
    if (quote.price !== row.price) return null;
  } catch {
    return null;
  }
  const base = rate.base * factor;
  const charges = lines.map((r) => ({
    ...r,
    delta: r.delta * (r.kind === "order" ? 1 : factor),
    perPiece: r.kind === "unit" || (r.kind === "fixed" && !!band),
  }));
  if (
    charges.some((r) => !Number.isSafeInteger(r.delta)) ||
    charges.reduce((sum, r) => sum + r.delta, base) !== total
  )
    return null;
  const covered = new Set(charges.map((r) => r.field));
  const included = Object.entries(row.options).filter(
    ([field]) => field !== name && !covered.has(field),
  );
  return {
    base,
    unitBase: band ? rate.base : undefined,
    count: n,
    charges,
    included,
  };
}
