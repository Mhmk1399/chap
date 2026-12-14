import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((f) => {
    const path = join(dir, f.name);
    return f.isDirectory() ? files(path) : [path];
  });
}

test("theme variables resolve and UI color literals stay in theme.css", () => {
  const theme = readFileSync("app/theme.css", "utf8");
  const declared = new Set(
    [...theme.matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1]),
  );
  for (const path of [...files("app"), ...files("components")]) {
    if (!/\.(css|tsx)$/.test(path)) continue;
    const source = readFileSync(path, "utf8");
    if (path !== "app/theme.css") {
      assert.doesNotMatch(
        source,
        /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|oklch)\(/i,
        path,
      );
    }
    for (const [, token] of source.matchAll(/var\(\s*(--[\w-]+)/g)) {
      assert.ok(declared.has(token) || source.includes(token + ":"), token + " in " + path);
    }
  }
});
