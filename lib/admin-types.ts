import type { Product, Cart } from "./types";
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
export type AdminOrder = Cart & {
  address?: import("./types").Address;
  number: string;
  customer: { name: string; phone: string };
  submittedAt: string;
  revision: number;
  status: keyof typeof statuses;
};
export type AdminData = {
  me: Viewer;
  userCount: number;
  users: ManagedUser[];
  roles: RoleInfo[];
  categoryCounts: Record<string, number>;
  products: AdminProduct[];
  categories: Category[];
  orders: AdminOrder[];
};

export const areas = {
  dashboard: "پیشخوان",
  products: "محصولات و ویژگی‌ها",
  categories: "دسته‌بندی‌ها",
  prices: "قیمت‌ها",
  orders: "سفارش‌ها",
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
