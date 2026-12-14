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
  number: string;
  customer: { name: string; phone: string };
  submittedAt: string;
  revision: number;
  status: keyof typeof statuses;
};
export type AdminData = {
  me: Viewer;
  users: Staff[];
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
export type Staff = {
  username: string;
  name: string;
  active: boolean;
  permissions: Permissions;
  revision: number;
};
export type Viewer = {
  username: string;
  name: string;
  owner: boolean;
  permissions: Permissions;
};
