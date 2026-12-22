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
export type AdminProduct = Product & { active: boolean; revision?: number };
export type Category = { id: string; title: string };
export type AdminOrder = CustomerOrder & {
  production?: import("./types").ProductionJob[];
  customer: { name: string; phone: string };
  revision: number;
};
export type AdminData = {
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
export type RoleInfo = {
  key: string;
  name: string;
  permissions: Permissions;
  revision: number;
};
export type ManagedUser = {
  role: string;
  phone?: string;
  username: string;
  name: string;
  active: boolean;
  permissions?: Permissions;
  revision: number;
};
export type Viewer = {
  roleName?: string;
  role?: string;
  username: string;
  name: string;
  owner: boolean;
  permissions: Permissions;
};

export function panelSections(me: Viewer): (Area | "users")[] {
  const visible = (Object.keys(areas) as Area[]).filter(
    (key) => me.permissions[key] !== "none",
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
