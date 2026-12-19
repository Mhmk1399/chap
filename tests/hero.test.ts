import { test } from "node:test";
import assert from "node:assert/strict";
import { validHeroLink } from "../lib/hero";
test("poster accepts optional storefront and web links only", () => {
  for (const link of [
    "",
    "/product/card",
    "#catalog",
    "https://example.com/x?q=1",
    "/محصول",
  ])
    assert.ok(validHeroLink(link));
  for (const link of [
    "javascript:alert(1)",
    "//example.com",
    "/\\example.com",
    "data:text/html,test",
    "https://",
    "https://user:pass@example.com",
  ])
    assert.equal(validHeroLink(link), false);
});
