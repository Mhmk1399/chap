import { areas, type Permissions, type Viewer, type Area } from "./admin-types";
import { Problem } from "./http";

export const owner: Viewer = {
  name: "مدیر اصلی",
  username: "admin",
  owner: true,
  role: "superadmin",
  permissions: {
    dashboard: "read",
    production: "write",
    tasks: "write",
    hero: "write",
    seller: "write",
    categories: "write",
    products: "write",
    prices: "write",
    orders: "write",
    payments: "write",
    shipments: "write",
    shipping: "write",
  },
};

export function parsePermissions(input: unknown): Permissions {
  const invalid = () => new Problem("سطح دسترسی معتبر نیست.");
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw invalid();
  const values: Record<string, unknown> = {
    hero: "none",
    seller: "none",
    tasks: "none",
    production: (input as Record<string, unknown>).orders,
    payments: "none",
    shipments: "none",
    shipping: "none",
    ...input,
  };
  if (Object.keys(values).length !== Object.keys(areas).length) throw invalid();
  return Object.fromEntries(
    Object.keys(areas).map((key) => {
      const level = values[key];
      if (
        level !== "none" &&
        level !== "read" &&
        !(key !== "dashboard" && level === "write")
      )
        throw invalid();
      return [key, level];
    }),
  ) as Permissions;
}

export function forbidden(): never {
  throw new Problem("اجازه انجام این عملیات را ندارید.", 403);
}
export function writable(me: Viewer, area: Area) {
  if (me.permissions[area] !== "write") forbidden();
}
export function authorize(me: Viewer, action: unknown) {
  switch (action) {
    case "saveRole":
    case "deleteRole":
    case "saveUser":
    case "deleteUser":
      if (!me.owner) forbidden();
      return;
    case "saveCategory":
    case "deleteCategory":
      return writable(me, "categories");
    case "deleteProduct":
      writable(me, "prices");
      return writable(me, "products");
    case "saveProduct":
      return writable(me, "products");
    case "savePrices":
      return writable(me, "prices");
    case "verifyPayment":
      return writable(me, "payments");
    case "saveShipping":
      return writable(me, "shipping");
    case "shipment":
      return writable(me, "shipments");
    case "order":
      return writable(me, "orders");
    default:
      forbidden();
  }
}
