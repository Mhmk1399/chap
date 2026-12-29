import type { Product, CustomerOrder } from "./types";
export const statuses = {
  pending: "در انتظار بررسی",
  confirmed: "تأیید شده",
  printing: "در حال چاپ",
  ready: "آماده تحویل",
  shipped: "ارسال شده",
  delivered: "تحویل شده",
  cancelled: "لغو شده",
} as const;
export type StepRole = {
  key: string;
  name: string;
  journey: boolean;
  production: boolean;
};
export type WorkTask = {
  sku: string;
  stage: string;
  reviewing: boolean;
  claim?: import("./types").TaskClaim;
  number: string;
  status: AdminOrder["status"];
  title: string;
  options: Record<string, string>;
  index: number;
  roleName: string;
  writable: boolean;
} & (
  | { kind: "journey"; job?: import("./journey").Journey }
  | { kind: "production"; job?: import("./types").ProductionJob }
);
export type AdminProduct = Product & { active: boolean; revision?: number };
export type Category = { id: string; title: string };
export type AdminOrder = CustomerOrder & {
  production?: import("./types").ProductionJob[];
  customer: { name: string; phone: string };
  revision: number;
};
export type ProductionOrder = Pick<
  AdminOrder,
  "number" | "status" | "production"
> & {
  customer: { name: string };
  items: Pick<AdminOrder["items"][number], "title" | "sku" | "options">[];
};
export type AdminData = {
  productionOrders?: ProductionOrder[];
  tasks?: WorkTask[];
  stepRoles?: StepRole[];
  aiReady?: boolean;
  paymentReady?: boolean;
  journeySmsReady?: boolean;
  me: Viewer;
  userCount: number;
  users: ManagedUser[];
  roles: RoleInfo[];
  categoryCounts: Record<string, number>;
  products: AdminProduct[];
  categories: Category[];
  orders: AdminOrder[];
  payments: {
    id: string;
    number: string;
    customer?: AdminOrder["customer"];
    amount: number;
    status: "pending" | "expired" | "paid";
    requestedAt: string;
    paidAt?: string;
    paidRef?: string;
    canVerify: boolean;
  }[];
  shipping?: import("./types").ShippingConfig;
  shipments: (Pick<
    AdminOrder,
    | "delivery"
    | "number"
    | "customer"
    | "address"
    | "revision"
    | "status"
    | "tracking"
  > & { shippedAt?: string; deliveredAt?: string })[];
};

export const areas = {
  dashboard: "پیشخوان",
  tasks: "کارتابل تیم",
  production: "تولید",
  hero: "اسلایدر صفحه اصلی",
  seller: "تنظیمات فاکتور",
  products: "محصولات و ویژگی‌ها",
  categories: "دسته‌بندی‌ها",
  prices: "قیمت‌ها",
  orders: "سفارش‌ها",
  payments: "پرداخت‌ها",
  shipments: "ارسال‌ها",
  shipping: "روش‌های ارسال",
} as const;
export type Area = keyof typeof areas;
export type Level = "none" | "read" | "write";
export type Permissions = Record<Area, Level>;
export function mergePermissions(groups: Permissions[]): Permissions {
  const levels: Level[] = ["none", "read", "write"];
  return Object.fromEntries(
    (Object.keys(areas) as Area[]).map((k) => [
      k,
      levels[Math.max(0, ...groups.map((g) => levels.indexOf(g[k])))],
    ]),
  ) as Permissions;
}
export function stepAccess(
  me: Viewer,
  kind: "journey" | "production",
  key?: string,
  write = false,
) {
  if (me.owner) return true;
  const allowed = (level: Level) =>
    level === "write" || (!write && level === "read");
  const area = kind === "journey" ? "orders" : "production";
  if (!key) return allowed(me.permissions[area]);
  return (
    (key === me.role || !!me.extraRoles?.includes(key)) &&
    (allowed(me.permissions.tasks) || allowed(me.permissions[area]))
  );
}

export type RoleInfo = {
  key: string;
  name: string;
  permissions: Permissions;
  revision: number;
};
export type ManagedUser = {
  extraRoles?: string[];
  role: string;
  phone?: string;
  username: string;
  name: string;
  active: boolean;
  permissions?: Permissions;
  revision: number;
};
export type Viewer = {
  id?: string;
  extraRoles?: string[];
  roleName?: string;
  role?: string;
  username: string;
  name: string;
  owner: boolean;
  permissions: Permissions;
};

export function panelSections(me: Viewer): (Area | "users")[] {
  const visible = (Object.keys(areas) as Area[]).filter(
    (key) => key === "tasks" || me.permissions[key] !== "none",
  );
  const ordered = visible.sort(
    (a, b) =>
      Number(me.permissions[b] === "write") -
      Number(me.permissions[a] === "write"),
  );
  return [
    ...ordered.filter((k) => k === "dashboard"),
    ...ordered.filter((k) => k !== "dashboard"),
    ...(me.owner ? ["users" as const] : []),
  ];
}
