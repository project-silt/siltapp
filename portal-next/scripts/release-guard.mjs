// Release builds come from committed files only, and say which commit they are.
//   node scripts/release-guard.mjs          before the build: refuse a dirty tree, check shared scripts parse
//   node scripts/release-guard.mjs --stamp  after the build: write dist/version.txt with the commit
import {execFileSync} from "node:child_process";
import {readdirSync, writeFileSync} from "node:fs";
import {dirname, join, resolve} from "node:path";
import {fileURLToPath} from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const git = (...a) => execFileSync("git", a, {cwd: root, encoding: "utf8"}).trim();
const commit = git("rev-parse", "--short", "HEAD");

if (process.argv.includes("--stamp")) {
  writeFileSync(join(root, "portal-next/dist/version.txt"), commit + "\n");
  console.log(`release-guard: dist/version.txt = ${commit}`);
  process.exit(0);
}

const dirty = git("status", "--porcelain", "--", "portal", "portal-next", "chain", "vendor", "ops", "silt.svg");
if (dirty) { console.error("release-guard: uncommitted or untracked files in what a release ships; commit or stash them first:\n" + dirty); process.exit(1); }

const walk = d => readdirSync(d, {withFileTypes: true}).flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
for (const dir of ["portal", "chain", "vendor"]) {
  for (const f of walk(join(root, dir)).filter(f => f.endsWith(".mjs") && !f.endsWith(".test.mjs") && !f.includes("/e2e/"))) {
    try { execFileSync(process.execPath, ["--check", f], {stdio: "pipe"}); }
    catch (e) { console.error(`release-guard: ${f.slice(root.length + 1)} does not parse\n${e.stderr}`); process.exit(1); }
  }
}
console.log(`release-guard: clean tree at ${commit}`);
