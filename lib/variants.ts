import type { OptionField, Product, Variant } from "./types";

export const MAX_VARIANTS = 2000;
export const MAX_FIELDS = 20;

export function combinationCount(fields: OptionField[]) {
  return fields.reduce((size, field) => size * field.values.length, 1);
}

// Used for products created before option definitions were stored separately.
export function fieldsFor(
  product: Pick<Product, "fields" | "variants">,
): OptionField[] {
  if (product.fields)
    return product.fields.map((f) => ({ ...f, values: [...f.values] }));
  return Object.keys(product.variants[0]?.options ?? {}).map((name) => ({
    name,
    display: "buttons",
    hint: "",
    values: [...new Set(product.variants.map((v) => v.options[name]))],
  }));
}

export function signature(options: Record<string, string>) {
  return JSON.stringify(
    Object.keys(options)
      .sort()
      .map((k) => [k, options[k]]),
  );
}

export function validateFields(input: unknown): OptionField[] {
  if (!Array.isArray(input) || input.length > MAX_FIELDS)
    throw new Error("حداکثر ۲۰ ویژگی برای هر محصول مجاز است.");
  const names = new Set<string>();
  const result = input.map((field): OptionField => {
    const name = typeof field?.name === "string" ? field.name.trim() : "";
    if (
      !name ||
      name.length > 60 ||
      name.startsWith("$") ||
      /[.\0]/.test(name) ||
      Object.hasOwn(Object.prototype, name) ||
      name === "prototype"
    )
      throw new Error("نام هر ویژگی باید معتبر و حداکثر ۶۰ حرف باشد.");
    if (names.has(name)) throw new Error("نام ویژگی‌ها نباید تکراری باشد.");
    names.add(name);
    if (field.display !== "select" && field.display !== "buttons")
      throw new Error("نوع نمایش ویژگی نامعتبر است.");
    if (
      !Array.isArray(field.values) ||
      !field.values.length ||
      field.values.length > MAX_VARIANTS
    )
      throw new Error(
        "برای هر ویژگی حداقل یک مقدار و حداکثر ۲۰۰۰ مقدار وارد کنید.",
      );
    const values = field.values.map((v: unknown) => {
      if (
        typeof v !== "string" ||
        !v.trim() ||
        v.trim().length > 120 ||
        v.includes("\0")
      )
        throw new Error("مقدار ویژگی نباید خالی یا بیش از ۱۲۰ حرف باشد.");
      return v.trim();
    });
    if (new Set(values).size !== values.length)
      throw new Error("مقدار تکراری در ویژگی «" + name + "» مجاز نیست.");
    const hint = field.hint ?? "";
    if (typeof hint !== "string" || hint.length > 300)
      throw new Error("راهنمای ویژگی باید حداکثر ۳۰۰ حرف باشد.");
    return { name, display: field.display, hint: hint.trim(), values };
  });
  return result;
}

export function generateVariants(
  input: OptionField[],
  previous: Variant[] = [],
): Variant[] {
  const fields = validateFields(input);
  if (combinationCount(fields) > MAX_VARIANTS)
    throw new Error(
      "تعداد ترکیب‌ها از سقف ۲۰۰۰ بیشتر است. تعداد گزینه‌ها را کمتر کنید.",
    );
  const prices = new Map(previous.map((v) => [signature(v.options), v]));
  let options: Record<string, string>[] = [{}];
  for (const field of fields) {
    options = options.flatMap((row) =>
      field.values.map((value) => ({ ...row, [field.name]: value })),
    );
  }
  return options.map((row) => {
    const matched = prices.get(signature(row));
    return matched
      ? { ...matched, options: row, active: matched.active !== false }
      : { sku: "", active: true, days: 1, price: 0, options: row };
  });
}

export function publishedProduct(product: Product): Product | null {
  const variants = product.variants.filter((v) => v.active !== false);
  if (!variants.length) return null;
  const fields = fieldsFor(product).map((field) => {
    const available = new Set(variants.map((v) => v.options[field.name]));
    return {
      ...field,
      values: field.values.filter((value) => available.has(value)),
    };
  });
  return { ...product, variants, fields };
}
