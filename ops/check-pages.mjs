// Every page named in the old portal's ROUTES must export a render function (node --check cannot see a missing export).
//   node ops/check-pages.mjs        (run by ops/build-portal.sh and by the portal tests)
import {readFileSync, existsSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "portal");
const app = readFileSync(join(root, "app.mjs"), "utf8");
const block = app.match(/const ROUTES = \{([\s\S]*?)\};/)?.[1];
if (!block) { console.error("check-pages: ROUTES not found in portal/app.mjs"); process.exit(1); }
const pages = [...new Set([...block.matchAll(/:\s*"([\w-]+)"/g)].map(m => m[1]))];
let bad = 0;
for (const p of pages) {
  const file = join(root, "pages", p + ".mjs");
  if (!existsSync(file)) { console.error(`check-pages: ${p}: portal/pages/${p}.mjs is missing`); bad++; continue; }
  if (!/^export\s+(async\s+)?function\s+render\s*\(/m.test(readFileSync(file, "utf8"))) { console.error(`check-pages: portal/pages/${p}.mjs does not export render()`); bad++; }
}
if (bad) process.exit(1);
console.log(`check-pages: ${pages.length} pages export render()`);
