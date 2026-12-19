import test from "node:test";
import assert from "node:assert/strict";
import { authorize, owner, parsePermissions } from "../lib/access";
import { Problem } from "../lib/shop";
import { encodePassword, matches } from "../lib/password";
import type { Viewer } from "../lib/admin-types";

const reader: Viewer = {
  name: "کارمند",
  username: "operator",
  owner: false,
  permissions: {
    dashboard: "read",
    categories: "read",
    orders: "read",
    payments: "none",
    shipments: "none",
    shipping: "none",
    products: "read",
    prices: "read",
  },
};
const operations = [
  "saveProduct",
  "savePrices",
  "deleteProduct",
  "saveCategory",
  "deleteCategory",
  "order",
  "shipment",
  "saveShipping",
  "verifyPayment",
  "saveUser",
  "deleteUser",
  "saveRole",
  "deleteRole",
];
const denied = (actor: Viewer, action: string) =>
  assert.throws(
    () => authorize(actor, action),
    (err) => err instanceof Problem && err.status === 403,
  );
test("read-only roles cannot modify any section; unknown actions fail closed", () => {
  for (const operation of operations) {
    denied(reader, operation);
    authorize(owner, operation);
  }
  denied(owner, "unknown");
});
test("account management remains owner-only even for full staff access", () => {
  const staff = { ...reader, permissions: owner.permissions };
  denied(staff, "saveUser");
  denied(staff, "deleteUser");
});
test("independent pricing, product, order and category grants", () => {
  const actor = structuredClone(reader);
  actor.permissions.prices = "write";
  authorize(actor, "savePrices");
  for (const op of operations.filter((op) => op !== "savePrices"))
    denied(actor, op);
  actor.permissions.products = "write";
  authorize(actor, "deleteProduct");
  denied(actor, "order");
  denied(actor, "saveCategory");
});
test("permissions must be an explicit, complete matrix", () => {
  const p = reader.permissions;
  assert.deepEqual(parsePermissions(p), p);
  for (const invalid of [
    {},
    { ...p, dashboard: "write" },
    { ...p, orders: "admin" },
    { ...p, owner: true },
    null,
  ]) {
    assert.throws(() => parsePermissions(invalid), Problem);
  }
});
test("staff passwords are individually salted and validated", async () => {
  const sample = "unit-test-credential";
  const a = await encodePassword(sample);
  assert.notEqual(a, await encodePassword(sample));
  assert.ok(await matches(sample, a));
  assert.ok(!(await matches("other", a)));
  await assert.rejects(encodePassword("short"), Problem);
});

import { User, Role } from "../models/user";
test("one user schema supports customers, personal permissions and arbitrary shared roles", async () => {
  const account = new User({
    name: "test",
    phone: "09000000001",
    passwordHash: "hashed",
  });
  assert.equal(account.role, "user");
  await account.validate();
  for (let n = 0; n < 10; n++) {
    const role = new Role({
      key: "custom-" + n,
      name: "team " + n,
      permissions: reader.permissions,
    });
    await role.validate();
    account.role = role.key;
    await account.validate();
  }
  account.role = "admin";
  await assert.rejects(account.validate());
  account.permissions = reader.permissions;
  await account.validate();
  account.role = "superadmin";
  await account.validate();
  account.passwordHash = undefined;
  await assert.rejects(account.validate());
});
test("shared role administration is reserved for the owner", () => {
  for (const action of ["saveRole", "deleteRole"])
    denied({ ...reader, permissions: owner.permissions }, action);
});

import { panelSections } from "../lib/admin-types";
test("dashboard navigation follows grants and prioritizes editable work when dashboard is hidden", () => {
  const actor = structuredClone(reader);
  actor.permissions = {
    dashboard: "none",
    products: "read",
    categories: "none",
    prices: "none",
    orders: "write",
    payments: "none",
    shipments: "none",
    shipping: "none",
  };
  assert.deepEqual(panelSections(actor), ["orders", "products"]);
  actor.permissions.dashboard = "read";
  assert.deepEqual(panelSections(actor), ["dashboard", "orders", "products"]);
  assert.ok(panelSections(owner).includes("users"));
});

test("payment and shipment permissions remain independent for legacy staff", () => {
  const { payments, shipments, shipping, ...legacy } = reader.permissions;
  const actor = { ...reader, permissions: parsePermissions(legacy) };
  assert.equal(actor.permissions.payments, payments);
  assert.equal(actor.permissions.shipments, shipments);
  actor.permissions.orders = "write";
  denied(actor, "shipment");
  denied(actor, "verifyPayment");
  actor.permissions.shipments = "write";
  authorize(actor, "shipment");
  assert.equal(actor.permissions.shipping, shipping);
  denied(actor, "saveShipping");
  actor.permissions.shipping = "write";
  authorize(actor, "saveShipping");
  denied(actor, "verifyPayment");
  actor.permissions.payments = "write";
  authorize(actor, "verifyPayment");
});
