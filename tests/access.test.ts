import test from "node:test";
import assert from "node:assert/strict";
import { authorize, owner, parsePermissions } from "../lib/access";
import { Problem } from "../lib/shop";
import { encodePassword, matches } from "../lib/staff";
import type { Viewer } from "../lib/admin-types";

const reader: Viewer = {
  name: "کارمند",
  username: "operator",
  owner: false,
  permissions: {
    dashboard: "read",
    categories: "read",
    orders: "read",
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
  "saveUser",
  "deleteUser",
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
