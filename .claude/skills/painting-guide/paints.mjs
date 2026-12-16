// Created by Claude (claude-opus-5-5)
// Date: 2026-10-25
// Updated by Claude (claude-opus-5-5) on 2026-12-16: catalogue parsing, matching and conversion now come from the
// Painting Guides app's paint-match.js, so the skill and the app give the same answers.
//
// Paint lookups for instruction sets, over Paint Rack's catalogue (apps/warhammer-paint/paints.js).
//
//   node paints.mjs projects <backup.json>
//       Lists the Paint Rack projects in a backup, with their paints.
//   node paints.mjs match [--to <Brand>] [--from <Brand>] [--backup <backup.json>] [--project <name>] [--in <file>] [names...]
//       Resolves paint names (one per argument or per line of --in, or every paint in --project) to catalogue paints.
//       Each result's `from.id` is the catalogue id to put in set.json. With --to, also shows the closest paint of the
//       same type in that brand, as the viewer will convert it: use this to check a suggestedBrand. With --backup, tags
//       each final paint owned or not. Prints JSON to stdout and a readable table to stderr.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm from "node:vm";

const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, "..", "..", "..", "apps", "painting-guides");
const { parseCatalog, convert, resolveName, pasteLine } = await import(pathToFileURL(join(app, "paint-match.js")).href);
const catalogPath = join(app, "..", "warhammer-paint", "paints.js");

function loadCatalog(backup) {
  const ctx = { window: {} };
  vm.runInNewContext(readFileSync(catalogPath, "utf8"), ctx);
  return parseCatalog(ctx.window.PAINT_COLLECTIONS, backup?.custom || []);
}

const norm = s => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const args = process.argv.slice(2);
const cmd = args.shift();
const fail = msg => { console.error(msg); process.exit(1); };
const opt = name => {
  const i = args.indexOf("--" + name);
  if (i < 0) return null;
  const v = args[i + 1];
  if (v == null || v.startsWith("--")) fail(`--${name} needs a value`);
  args.splice(i, 2);
  return v;
};
const readJson = (path, what) => {
  if (!path) fail(`Missing ${what} path`);
  try { return JSON.parse(readFileSync(path, "utf8")); } catch (e) { fail(`Can't read ${what} "${path}": ${e.message}`); }
};
const short = p => ({ id: p.id, brand: p.brand, range: p.range, name: p.name, code: p.code, hex: p.hex, metal: p.metal, type: p.type });
const label = p => `${p.brand} ${p.range} ${p.name}${p.code ? " " + p.code : ""}`;

if (cmd === "projects") {
  const backup = readJson(args[0], "backup");
  const byId = new Map(loadCatalog(backup).map(p => [p.id, p]));
  for (const pr of backup.projects || []) {
    const items = pr.items || [];
    console.log(`${pr.name} (${items.length} paints)`);
    for (const id of items) console.log("  " + (byId.has(id) ? label(byId.get(id)) : id + " (not in catalogue)"));
  }
} else if (cmd === "match") {
  const to = opt("to"), from = opt("from"), backupPath = opt("backup"), project = opt("project"), inFile = opt("in");
  const unknown = args.find(a => a.startsWith("--"));
  if (unknown) fail(`Unknown option ${unknown}. Options: --to, --from, --backup, --project, --in`);
  const backup = backupPath ? readJson(backupPath, "backup") : null;
  const pool = loadCatalog(backup);
  const byId = new Map(pool.map(p => [p.id, p]));
  if (to && !pool.some(p => p.brand === to)) fail(`Unknown brand "${to}". Brands: ${[...new Set(pool.map(p => p.brand))].join(", ")}`);
  const owned = new Set(backup?.owned || []);

  let inputs;
  if (project) {
    const pr = (backup?.projects || []).find(x => norm(x.name) === norm(project));
    if (!pr) fail(`No project "${project}" in the backup. Run: node paints.mjs projects <backup.json>`);
    inputs = (pr.items || []).map(id => ({ line: id, hit: byId.has(id) ? { paint: byId.get(id), guess: false } : null }));
  } else {
    const lines = inFile ? readFileSync(inFile, "utf8").split(/\r?\n/) : args;
    inputs = lines.map(s => s.trim()).filter(Boolean).map(line => ({ line, hit: resolveName(line, pool, from) }));
  }

  const out = inputs.map(({ line, hit }) => {
    if (!hit) return { input: line, from: null, to: null, final: null, flag: "not found" };
    const src = hit.paint;
    const r = { input: line, from: short(src), to: null, deltaE: null, guess: hit.guess || undefined, flag: null };
    if (to && src.brand !== to) {
      const c = convert(src, to, pool);
      if (c.flag === "none") r.flag = `no ${to} ${src.type} paint, kept original`;
      else {
        r.to = short(c.paint);
        r.deltaE = c.deltaE;
        if (c.flag === "weak") r.flag = `weak match (deltaE ${c.deltaE})`;
      }
    }
    const fin = r.to || r.from;
    r.final = { ...fin, owned: backup ? owned.has(fin.id) : undefined };
    return r;
  });

  const finals = [...new Map(out.filter(r => r.final).map(r => [r.final.id, r.final])).values()];
  console.log(JSON.stringify({ to: to || null, paints: out, pasteList: finals.map(pasteLine).join("\n") }, null, 2));
  for (const r of out) {
    const left = r.from ? label(r.from) + (r.guess ? " (guessed)" : "") : `"${r.input}"`;
    const right = r.to ? `-> ${label(r.to)}  dE ${r.deltaE}` : "";
    const own = r.final && backup ? (r.final.owned ? "  [owned]" : "  [to buy]") : "";
    console.error(`${left}  ${right}${own}${r.flag ? "  ! " + r.flag : ""}`);
  }
} else {
  fail("Usage: node paints.mjs projects <backup.json> | match [--to Brand] [--from Brand] [--backup file] [--project name] [--in file] [names...]");
}
