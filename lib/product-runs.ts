import { comparePrintRuns, quantityField } from "./print-quantity";
import { fieldsFor } from "./variants";
import type { Product, Variant } from "./types";
import { parseRange } from "./run-range";
export { runNumber } from "./run-range";

// Only the combination calculator and existing order snapshots use a flat selection.
export function forCalculation<T extends Product>(product: T): T {
  const run = product.printRuns;
  if (!run) return product;
  const fields = [...(product.fields ?? [])];
  fields.splice(run.position, 0, {
    name: run.name,
    values: run.values,
    display: "select",
    hint: run.hint ?? "",
  });
  return {
    ...product,
    printRuns: null,
    fields,
    variants: product.variants.map(({ runValue, ...v }) => ({
      ...v,
      options: { ...v.options, [run.name]: runValue! },
    })),
  };
}

export function forStorage<T extends Product>(product: T): T {
  if (product.printRuns) return product;
  const fields = fieldsFor(product);
  const run = quantityField(fields);
  if (!run) return { ...product, printRuns: null };
  const printRuns = {
    name: run.name,
    values: run.values,
    position: fields.indexOf(run),
    hint: run.hint,
  };
  return {
    ...product,
    printRuns,
    fields: fields.filter((f) => f !== run),
    variants: product.variants.map((v) => {
      const { [run.name]: runValue, ...options } = v.options;
      return { ...v, runValue, options };
    }),
  };
}

// Manual tariffs have no independent base. Label the cheapest active combination explicitly.
export function runChoices(
  product: Product,
  field: ReturnType<typeof quantityField>,
  selected?: Variant,
  quantity?: number,
) {
  if (!field) return [];
  const bases = new Map(
    product.runPrices?.map((r) => [
      r.value,
      r.base * (parseRange(r.value)?.min ?? 1),
    ]),
  );
  const groups = new Map<string, typeof product.variants>();
  for (const v of product.variants) {
    if (v.active === false) continue;
    const key = v.options[field.name];
    const group = groups.get(key) ?? [];
    group.push(v);
    groups.set(key, group);
  }
  const options = Object.entries(selected?.options ?? {}).filter(
    ([key]) => key !== field.name,
  );
  const choices = field.values.flatMap((value) => {
    const rows = groups.get(value);
    if (!rows?.length) return [];
    const base = bases.get(value);
    const lowest = rows.reduce((a, b) => (a.price <= b.price ? a : b));
    const target = selected
      ? rows.find((row) => options.every(([k, v]) => row.options[k] === v))
      : (rows.find((v) => v.price === base) ?? lowest);
    const total = selected
      ? target
      : {
          ...lowest,
          ...(base !== undefined ? { price: base, flatFee: undefined } : {}),
        };
    return [{ value, base, target, total, rows }];
  });
  const counts = new Map<Variant, number>();
  if (quantity)
    for (const choice of choices) {
      const b = parseRange(choice.value);
      if (choice.total && b && quantity >= b.min && quantity <= b.max)
        counts.set(choice.total, quantity);
    }
  const metrics = comparePrintRuns(
    [field],
    choices.flatMap((c) => (c.total ? [c.total] : [])),
    counts,
  );
  const best = new Map<string, Variant>();
  for (const [row, run] of metrics) {
    const previous = best.get(run.unit);
    const current = previous && metrics.get(previous);
    if (
      !current ||
      run.unitPrice < current.unitPrice ||
      (run.unitPrice === current.unitPrice && run.quantity < current.quantity)
    )
      best.set(run.unit, row);
  }
  const winners = new Set(best.values());
  return choices.map((choice) => ({
    bestValue: !!choice.total && winners.has(choice.total),
    ...choice,
    metrics: choice.total ? metrics.get(choice.total) : undefined,
  }));
}
