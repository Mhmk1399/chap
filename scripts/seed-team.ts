import { loadEnvConfig } from "@next/env";
import mongoose from "mongoose";
import { randomUUID, randomBytes } from "node:crypto";
import { writeFileSync, existsSync, readFileSync } from "node:fs";
import { User, Role } from "../models/user";
import { Order } from "../models/order";
import { Products } from "../models/product";
import { areas } from "../lib/admin-types";
import { encodePassword } from "../lib/password";
import { parseProduct } from "../lib/admin";
import { storedFixture } from "../tests/price-fixture";
import { forStorage } from "../lib/product-runs";
import { checkoutOptions, quoteDelivery } from "../lib/checkout";
import { validateRoles } from "../lib/work";
import { connect } from "../lib/db";
import { mkdirSync } from "node:fs";
loadEnvConfig(process.cwd());
async function main() {
  if (!process.argv.includes("--create-test-team"))
    throw Error("Explicit --create-test-team required");
  mkdirSync(".local", { recursive: true, mode: 0o700 });
  await connect();
  if (await Products.exists({ slug: "qa-print-card" })) {
    console.log("Test product already exists. No data changed.");
    return;
  }
  const file = ".local/test-logins.json";
  const existing = await Role.findOne({ name: "laminet" }).lean();
  const grants = (extra: Record<string, string>) => ({
    ...Object.fromEntries(Object.keys(areas).map((k) => [k, "none"])),
    ...extra,
  });
  const roles: {
    key: string;
    name: string;
    permissions: ReturnType<typeof grants>;
  }[] = [];
  const users: {
    name: string;
    role: string;
    passwordHash: string;
    phone?: string;
    username?: string;
    permissions?: ReturnType<typeof grants>;
    extraRoles?: string[];
    addresses?: (typeof address)[];
  }[] = [];
  const names = {
    check: "کنترل فایل",
    design: "طراحی",
    print: "چاپ",
    lam: "لمینت",
    cut: "برش",
    pack: "بسته‌بندی",
    ship: "ارسال",
    finance: "مالی",
    orders: "مدیر سفارش",
    customer: "مشتری",
  };
  const keys: Record<string, string> = {};
  const address = {
    title: "آزمایشی",
    city: "تهران",
    street: "نشانی آزمایشی، پلاک ۱، ارسال واقعی نشود",
    postalCode: "1234567890",
  };
  const logins: {
    id: string;
    name: string;
    login: string;
    password: string;
  }[] = existsSync(file)
    ? JSON.parse(readFileSync(file, "utf8"))
    : Object.entries(names).map(([id, name]) => ({
        id,
        name,
        login: id === "customer" ? "09000000621" : "qa_" + id,
        password: randomBytes(16).toString("base64url"),
      }));
  for (const { id, name, login, password } of logins) {
    const customer = id === "customer",
      admin = id === "orders";
    const role = (keys[id] = customer
      ? "user"
      : admin
        ? "admin"
        : randomUUID());
    const permissions = grants(
      id === "ship"
        ? { shipments: "write" }
        : id === "finance"
          ? { payments: "read" }
          : admin
            ? { orders: "write", tasks: "read" }
            : { tasks: "write" },
    );
    if (!customer && !admin)
      roles.push({ key: role, name: "تست · " + name, permissions });
    users.push({
      name: "تست · " + name,
      role,
      passwordHash: await encodePassword(password),
      ...(admin ? { permissions } : {}),
      ...(id === "lam" && existing ? { extraRoles: [existing.key] } : {}),
      ...(customer
        ? { phone: login, addresses: [address] }
        : { username: login }),
    });
  }
  const field = (label: string) => ({
    kind: "file",
    required: true,
    label,
    options: [],
  });
  const product = parseProduct({
    ...storedFixture(),
    slug: "qa-print-card",
    title: "کارت ویزیت آزمایشی · ارسال واقعی نشود",
    category: "کارت ویزیت",
    active: false,
    steps: [
      {
        title: "ارسال فایل چاپ",
        actor: "customer",
        roleKey: keys.check,
        hint: "فایل نمونه را بارگذاری کنید. کارشناس کنترل فایل آن را بررسی می‌کند.",
        fields: [field("فایل مشتری")],
      },
      {
        title: "نمونه نهایی چاپ",
        actor: "admin",
        roleKey: keys.design,
        customerApproval: true,
        hint: "پیش‌نمایش را برای تأیید مشتری ارسال کنید.",
        fields: [field("طرح نهایی")],
      },
    ],
    productionSteps: [
      ["print", "چاپ", "پس از تأیید مشتری کیفیت رنگ و تیراژ را بررسی کنید."],
      ["lam", "لمینت", "روکش مات را بررسی کنید."],
      ["cut", "برش", "برش و گردی گوشه‌ها را کنترل کنید."],
      ["pack", "بسته‌بندی", "تعداد و سلامت بسته را بررسی کنید."],
    ].map(([key, title, description]) => ({
      title,
      description,
      roleKey: keys[key],
    })),
  });
  const v = product.variants.find(
    (v) => v.options["روکش"] === "مات" && v.options["تیراژ"] === "50 عدد",
  )!;
  const item = {
    slug: product.slug,
    title: product.title,
    sku: v.sku,
    options: v.options,
    price: v.price,
    quantity: 50,
    days: v.days,
  };
  const { methods } = await checkoutOptions();
  const post = methods.find((m) => m.method === "post") ?? {
    id: "qa-post",
    title: "پست آزمایشی",
    method: "post",
    days: 3,
    fee: 35000,
  };
  const number = "CH-" + randomBytes(6).toString("hex").toUpperCase();
  if (!existsSync(file))
    writeFileSync(file, JSON.stringify(logins, null, 2), {
      flag: "wx",
      mode: 0o600,
    });
  await mongoose.connection.transaction(async (session) => {
    await Role.create(roles, { session, ordered: true });
    const created = await User.create(users, { session, ordered: true });
    const c = created.find((u) => u.role === "user")!;
    await Products.create([forStorage(product)], { session });
    await Order.create(
      [
        {
          number,
          owner: "customer:" + c._id,
          customer: { name: c.name, phone: c.phone },
          address,
          ...quoteDelivery(post.id, v.price, [post]),
          items: [item],
          journeys: [{ sku: v.sku, title: item.title, steps: product.steps }],
          production: [{ sku: v.sku, steps: product.productionSteps }],
          submittedAt: new Date(),
        },
      ],
      { session },
    );
  });
  console.log(number, v.price, users.length, roles.length);
  await validateRoles(product);
}
main()
  .catch((e) => {
    console.error(e.name, e.code, e.message.slice(0, 200));
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
