export type OptionField = {
  name: string;
  values: string[];
  display: "buttons" | "select";
  hint: string;
};
export type Variant = {
  active?: boolean;
  sku: string;
  options: Record<string, string>;
  price: number; // total for the entire print run in toman
  days: number;
};
export type Product = {
  images?: string[]; // Ordered media IDs. The first is the cover.
  slug: string;
  title: string;
  category: string;
  description: string;
  fields?: OptionField[];
  variants: Variant[];
};
export type CartItem = Pick<Product, "slug" | "title"> & Variant;
export type Cart = { items: CartItem[]; total: number };
