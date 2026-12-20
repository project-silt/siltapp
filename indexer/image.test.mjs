// The indexer image copies only what ops/indexer.Dockerfile lists. Every file the indexer imports (transitively) must be inside that list,
// or the container crashes at start (it did once: accounts.mjs imported portal/data/v2.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, existsSync} from "node:fs";
import {dirname, resolve, relative} from "node:path";
import {fileURLToPath} from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const copies = [...readFileSync(resolve(root, "ops/indexer.Dockerfile"), "utf8").matchAll(/^COPY\s+(\S+)\s+\S+/gm)].map(m => m[1]);
const shipped = f => { const r = relative(root, f); return copies.some(c => c.endsWith("/") ? r.startsWith(c) : r === c); };

test("every file the indexer imports is in the image", () => {
  const seen = new Set(), todo = [resolve(root, "indexer/server.mjs")], missing = [];
  while (todo.length) {
    const f = todo.pop(); if (seen.has(f)) continue; seen.add(f);
    if (!shipped(f)) { missing.push(relative(root, f)); continue; }
    if (!existsSync(f)) { missing.push(relative(root, f) + " (no such file)"); continue; }
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s[^"'\n]*?from\s*["'](\.[^"']+)["']|import\(\s*["'](\.[^"']+)["']\s*\)/g)) todo.push(resolve(dirname(f), m[1] ?? m[2]));
  }
  assert.deepEqual(missing, []);
  assert.ok(seen.size > 8, "walked the import tree (" + seen.size + " files)");
});
