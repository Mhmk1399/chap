import { parseProduct } from "../lib/admin";
import { publicRates } from "../lib/pricing";
import { generateVariants } from "../lib/variants";
import type { OptionField, Pricing, Product } from "../lib/types";

export function storedFixture() {
  const fields: OptionField[] = [
    {
      name: "تیراژ",
      values: ["50 عدد", "100 تا 500 عدد"],
      display: "select",
      hint: "",
    },
    {
      name: "روکش",
      values: ["بدون روکش", "مات"],
      display: "buttons",
      hint: "",
    },
    { name: "قالب", values: ["گرد"], display: "buttons", hint: "" },
  ];
  const pricing: Pricing = {
    base: 0,
    runField: "تیراژ",
    rules: [
      { field: "روکش", value: "مات", kind: "unit", amount: 300 },
      { field: "قالب", value: "گرد", kind: "order", amount: 25001 },
    ],
    runs: [
      {
        value: "50 عدد",
        base: 70000,
        rules: [{ field: "روکش", value: "مات", kind: "unit", amount: 400 }],
      },
      { value: "100 تا 500 عدد", base: 1000, rules: [] },
    ],
  };
  return parseProduct({
    slug: "price-test",
    title: "کارت ویزیت",
    description: "نمونه",
    category: "cards",
    active: true,
    fields,
    pricing,
    variants: generateVariants(fields),
  });
}
export function printFixture(): Product {
  const { pricing: formula, ...product } = storedFixture();
  return {
    ...product,
    runPrices: formula!.runs!.map(({ value, base }) => ({ value, base })),
    costRates: publicRates(formula!, product),
  };
}
