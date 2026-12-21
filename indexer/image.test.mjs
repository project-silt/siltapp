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

/** Relative module specifiers a source file imports or re-exports, including multi-line `import {\n a,\n b\n} from "./x.mjs"`. */
export const importsOf = src => [...src.matchAll(/(?:^|\n)\s*(?:import|export)\b[^"';]*?\bfrom\s*["'](\.[^"']+)["']|(?:^|\n)\s*import\s*["'](\.[^"']+)["']|import\(\s*["'](\.[^"']+)["']\s*\)/g)].map(m => m[1] ?? m[2] ?? m[3]);

test("the import finder sees one-line, multi-line, re-export, bare and dynamic imports", () => {
  const src = `import {a} from "./one.mjs";\nimport {\n  b,\n  c\n} from "../two.mjs";\nexport {d} from "./three.mjs";\nimport "./four.mjs";\nconst x = await import("./five.mjs");\nimport fs from "node:fs";`;
  assert.deepEqual(importsOf(src), ["./one.mjs", "../two.mjs", "./three.mjs", "./four.mjs", "./five.mjs"]);
});

test("every file the indexer imports is in the image", () => {
  const seen = new Set(), todo = [resolve(root, "indexer/server.mjs")], missing = [];
  while (todo.length) {
    const f = todo.pop(); if (seen.has(f)) continue; seen.add(f);
    if (!shipped(f)) { missing.push(relative(root, f)); continue; }
    if (!existsSync(f)) { missing.push(relative(root, f) + " (no such file)"); continue; }
    const src = readFileSync(f, "utf8");
    for (const spec of importsOf(src)) todo.push(resolve(dirname(f), spec));
  }
  assert.deepEqual(missing, []);
  assert.ok(seen.size > 8, "walked the import tree (" + seen.size + " files)");
});
