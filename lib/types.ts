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
  pricing?: Pricing | null;
  images?: string[]; // Ordered media IDs. The first is the cover.
  slug: string;
  title: string;
  category: string;
  description: string;
  fields?: OptionField[];
  variants: Variant[];
};
export type CartItem = Pick<Product, "slug" | "title"> &
  Variant & { files?: PrintFile[] };
export type Cart = {
  paidRef?: string;
  tracking?: string;
  review?: string;
  revision?: number;
  items: CartItem[];
  total: number;
};

export type PriceRule = {
  field: string;
  value: string;
  kind: "fixed" | "percent" | "multiplier";
  amount: number;
};
export type Pricing = { base: number; rules: PriceRule[] };
export type Address = {
  title: string;
  city: string;
  street: string;
  postalCode: string;
};
export type PrintFile = {
  specs?: string;
  id: string;
  name: string;
  size: number;
  side: "front" | "back";
};
export type Account = { name: string; phone: string; addresses: Address[] };
export type CustomerOrder = Cart & {
  number: string;
  submittedAt: string;
  status: keyof typeof import("./admin-types").statuses;
  address?: Address;
};
export type AccountData = {
  management?: boolean;
  sms?: boolean;
  payment?: boolean;
  account: Account | null;
  orders: CustomerOrder[];
};
