export type OptionField = {
  name: string;
  values: string[];
  display: "buttons" | "select";
  hint: string;
};
export type Variant = {
  flatFee?: number; // Included once in the minimum total of a range.
  runValue?: string;
  active?: boolean;
  sku: string;
  options: Record<string, string>;
  serviceFee?: number;
  price: number; // total for the entire print run in toman
  days: number;
};
export type TaskClaim = { userId: string; name: string; startedAt: string };
export type ProductionStep = {
  roleKey?: string;
  title: string;
  description: string;
};
export type ProductionJob = {
  sku: string;
  steps: (ProductionStep & {
    claim?: TaskClaim;
    completedAt?: string;
    note?: string;
    by?: string;
  })[];
};
export type Product = {
  productionSteps?: ProductionStep[];
  steps?: import("./journey").Step[];
  costRates?: { run?: string; base: number; rules: PriceRule[] }[];
  runPrices?: { value: string; base: number }[];
  printRuns?: {
    name: string;
    values: string[];
    position: number;
    hint?: string;
  } | null;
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
  Variant & { quantity?: number; files?: PrintFile[] };
export type Cart = {
  revision?: number;
  items: CartItem[];
  total: number;
};

export type PriceRule = {
  field: string;
  value: string;
  kind: "unit" | "order" | "fixed" | "percent" | "multiplier";
  amount: number;
};
// Range rates and fixed adjustments are per piece. Exact runs retain whole-run prices.
export type RunPrice = { value: string; base: number; rules: PriceRule[] };
export type Pricing = {
  base: number;
  rules: PriceRule[];
  runField?: string;
  runs?: RunPrice[];
};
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
export type ShippingConfig = { revision: number; methods: ShippingMethod[] };
export type ShippingMethod = Delivery & {
  id: string;
  title: string;
  days: number | null;
  active: boolean;
};
export type Delivery = {
  id?: string;
  title?: string;
  days?: number | null;
  method: "post" | "courier" | "pickup";
  fee: number | null;
};
export type Billing = {
  kind: "individual" | "company";
  official: boolean;
  name: string;
  nationalId?: string;
  economicCode?: string;
  registration?: string;
  postalCode?: string;
  address?: string;
};
export type CustomerOrder = {
  productionProgress?: {
    sku: string;
    steps: { title: string; done: boolean }[];
  }[];
  journeys?: import("./journey").Journey[];
  billing?: Billing;
  invoiceIssuedAt?: string;
  delivery?: Delivery;
  payments?: {
    amount: number;
    status: "paid" | "pending" | "expired";
    requestedAt: string;
    paidAt?: string;
    paidRef?: string;
  }[];
  shippedAt?: string;
  deliveredAt?: string;
  items: CartItem[];
  total: number;
  paidRef?: string;
  tracking?: string;
  review?: string;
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
