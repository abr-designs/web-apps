// Created by Claude (claude-opus-5-5)
// Date: 2026-12-16
//
// Renders one instruction set (set.html?set=<slug>) and handles the user's changes to it. Ported from the
// painting-guide skill's template: paint list, phases with steps, and Paint mode. Images are static files found by
// name (sets/<slug>/Images/<phase>.<step>.webp); a missing image shows the step's swatch card.
// Which paint a step shows: the user's swap for that step, then their swap for every step, then the set's own pick when
// the suggested brand is chosen, then the set's original converted to the chosen brand, then the original itself.

import { convert, pasteLine, deltaE, rgbToLab, hexToRgb, resolveName } from "./paint-match.js";
import { loadPaintRack } from "./paint-rack-link.js";
import { createNotesStore, MAX_BYTES, WARN_RATIO, ORIGINALS } from "./notes-store.js";
import { TECHNIQUES } from "./techniques.js";

const $ = sel => document.querySelector(sel);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Notes allow **bold** and nothing else.
const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
const fmt = t => { const s = Math.max(0, Math.floor(t)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
// Colours and links come from set.json; check them here too, so a bad value can't inject CSS or a script URL.
const hexOf = h => /^[0-9a-f]{6}$/i.test(h) ? h : "808080";
const isWebUrl = u => typeof u === "string" && /^https?:\/\//i.test(u);
const norm = s => s.toLowerCase().replace(/[^a-z0-9.]+/g, " ").trim();

const slug = new URLSearchParams(location.search).get("set") || "";
let SET, PHASES, PAINTS, VIDEO, RECIPES = new Map(), rack = null, byId = null, store, notes, done;
const STEPS = () => PHASES.flatMap(ph => ph.steps);

// ---------- Loading ----------

/** Fetches sets/<slug>/set.json and numbers its phases ("step2") and steps ("2.3") by position. @created Claude (claude-opus-5-5), 2026-12-16 */
async function loadSet(s) {
  if (!/^[a-z0-9-]+$/.test(s)) throw new Error("bad slug");
  const r = await fetch(`sets/${s}/set.json`, { cache: "no-cache" });
  if (!r.ok) throw Object.assign(new Error(r.status), { missing: r.status === 404 });
  const g = await r.json();
  if (!g || !Array.isArray(g.phases) || !g.phases.every(ph => ph && Array.isArray(ph.steps)) || !g.paints || typeof g.paints !== "object") throw new Error("bad shape");
  g.phases.forEach((ph, i) => { ph.id = `step${i + 1}`; ph.steps.forEach((st, j) => { st.id = `${i + 1}.${j + 1}`; }); });
  return g;
}

/** Recipe titles by slug, for the DIY links. Without them the links still work, with a generic label. @created Claude (claude-opus-5-5), 2026-12-20 */
async function loadRecipeTitles() {
  try { return new Map((await (await fetch("recipes/index.json", { cache: "no-cache" })).json()).map(r => [r.slug, r.title])); }
  catch { return new Map(); }
}

function showNotFound(missing) {
  const head = missing ? "Set not found" : "This guide couldn't load";
  const body = missing ? `There's no guide called "${esc(slug)}". It may have been renamed.` : "Its file is damaged or your connection dropped. Reload to try again.";
  document.title = `${head} · Painting Guides`;
  $("#title").textContent = head;
  $("#layout").innerHTML = `<div class="panel"><p class="summary">${body}</p><div><a class="btn" href="./">See all guides</a></div></div>`;
  $("#brand").closest("label").hidden = true;
}

// ---------- Paint resolution ----------

const convCache = new Map();
function currentBrand() {
  if (!rack) return ORIGINALS;
  const b = notes.brand || SET.suggestedBrand || ORIGINALS;
  return b === ORIGINALS || rack.brands.includes(b) ? b : ORIGINALS;
}

/** The set's paint as written: the catalogue entry when Paint Rack is loaded, else the name and hex from set.json. */
function originalOf(key) {
  const o = PAINTS[key];
  return (o.id && byId && byId.get(o.id)) || { id: o.id, name: o.name, hex: o.hex, metal: !!o.metal, brand: o.brand || "", range: "", code: "" };
}

/**
 * The paint a step shows for one of its paint keys, with where it came from: "step" or "set" (user swaps),
 * "pick" (the set's choice for its suggested brand), "converted", or "original". Converted results carry deltaE and flag ("weak" or "none").
 * @created Claude (claude-opus-5-5), 2026-12-16
 */
function resolvePaint(stepId, key) {
  const original = originalOf(key);
  if (byId) {
    const stepSwap = notes.steps[stepId]?.swaps?.[key];
    if (stepSwap && byId.has(stepSwap)) return { paint: byId.get(stepSwap), source: "step", original };
    const setSwap = notes.swaps[key];
    if (setSwap && byId.has(setSwap)) return { paint: byId.get(setSwap), source: "set", original };
    const brand = currentBrand();
    const pick = brand === SET.suggestedBrand && byId.get(PAINTS[key].pick);
    if (pick) return { paint: pick, source: pick === original ? "original" : "pick", original };
    if (brand !== ORIGINALS && PAINTS[key].id && byId.has(PAINTS[key].id)) {
      const ck = key + "|" + brand;
      if (!convCache.has(ck)) convCache.set(ck, convert(original, brand, rack.catalog));
      const r = convCache.get(ck);
      return { paint: r.paint, source: r.paint === original ? "original" : "converted", deltaE: r.deltaE, flag: r.flag, original };
    }
  }
  return { paint: original, source: "original", original };
}

const inCatalog = p => !!(byId && p.id && byId.has(p.id));
const amountOf = (step, key) => notes.steps[step.id]?.amounts?.[key] || step.amounts?.[key] || "";

// ---------- Rendering helpers ----------

/** @created Claude (claude-opus-5-5), 2026-12-16 */
function swatchCard(paints, id, area, big) {
  const seen = new Set();
  const sw = paints.filter(p => !seen.has(p.hex) && seen.add(p.hex)).map(p => `<span class="${p.metal ? "metal" : ""}" style="background-color:#${hexOf(p.hex)}"></span>`).join("");
  return `<div class="swatch-card${big ? " lg" : ""}" role="img" aria-label="${esc(area || "Paints")}">${id ? `<span class="sc-id">${esc(id)}</span>` : ""}${sw ? `<div class="sw">${sw}</div>` : ""}${area ? `<span class="sc-area">${esc(area)}</span>` : ""}</div>`;
}
const stepPaints = st => st.paints.map(k => resolvePaint(st.id, k).paint);

// Brand badges as Paint Rack draws them, from its PAINT_BRANDS config (set by paints.js): the brand's logo, or its
// short name on the brand colour. Logo paths are relative to Paint Rack's folder.
const brokenLogos = new Set();
/** @created Claude (claude-opus-5-5), 2026-12-16 */
function brandBadge(brand) {
  if (!brand || !rack) return "";
  const cfg = (window.PAINT_BRANDS || {})[brand] || {};
  const logo = cfg.logo ? rack.base + cfg.logo : "";
  if (logo && !brokenLogos.has(logo)) return `<img class="brand-badge" src="${esc(logo)}" alt="${esc(brand)}" title="${esc(brand)}" data-brand="${esc(brand)}">`;
  const words = brand.trim().split(/\s+/);
  const short = cfg.short || (words.length > 1 ? words.map(w => w[0]).join("").slice(0, 3) : brand.slice(0, 3)).toUpperCase();
  let hash = 0; for (const c of brand) hash = (hash * 31 + c.charCodeAt(0)) % 360;
  const color = /^#[0-9a-f]{3,8}$/i.test(cfg.color || "") ? cfg.color : `hsl(${hash} 45% 35%)`;
  return `<span class="brand-badge" style="--bb:${color}" title="${esc(brand)}">${esc(short)}</span>`;
}

const ICON_SWAP = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h13l-3-3M20 16H7l3 3"/></svg>';
/**
 * Paint chip; `swapped` ("step" or "set") marks a paint the user chose, with a highlight and a "Your swap" tag.
 * `other` is the brand name to tag on a paint from outside the chosen brand ("Citadel swap").
 */
function chip(p, swapped, other) {
  const cd = p.code || p.range || "";
  const tip = swapped === "step" ? "You swapped this paint for this step" : "You swapped this paint in every step";
  const tag = swapped ? `<span class="swap-tag" title="${tip}">${ICON_SWAP}Your swap</span>`
    : other ? `<span class="swap-tag other" title="This guide uses ${esc(other)} here instead of ${esc(currentBrand())}">${esc(other)} swap</span>` : "";
  return `<span class="chip${swapped ? " swapped" : ""}"><span class="dot${p.metal ? " metal" : ""}" style="background-color:#${hexOf(p.hex)}"></span>${brandBadge(p.brand)}<span><span class="nm">${esc(p.name)}</span> <span class="cd">${esc(cd)}</span>${tag}</span></span>`;
}

/** "Replaces ..." and conversion warnings for one resolved paint. */
const mine = r => (r.source === "step" || r.source === "set" ? r.source : null);
/** Brand of a paint the guide itself takes from outside the chosen brand, else "". */
const otherBrand = r => (!mine(r) && currentBrand() !== ORIGINALS && r.paint.brand !== currentBrand() ? r.paint.brand : "");

function wasLine(r) {
  const parts = [];
  if (r.source !== "original") parts.push(`Replaces ${esc(r.original.name)}${r.source === "converted" && r.deltaE != null ? ` (ΔE ${r.deltaE})` : ""}${r.source === "step" ? ", your swap for this step" : r.source === "set" ? ", your swap" : ""}`);
  const flag = r.flag === "weak" ? "Weak match: check the colour before buying" : r.flag === "none" ? `No ${esc(currentBrand())} paint of this type, kept the original` : "";
  return { text: parts.join(""), flag };
}

/** Links to the DIY recipes for these paint keys. Opens a new tab from Paint mode, so the slide stays put. @created Claude (claude-opus-5-5), 2026-12-20 */
function recipeLinks(keys, newTab) {
  return [...new Set(keys.map(k => PAINTS[k].recipe).filter(Boolean))].map(s =>
    `<a class="diy-link" href="recipe.html?recipe=${encodeURIComponent(s)}"${newTab ? ' target="_blank" rel="noopener"' : ""}>Make your own: ${esc(RECIPES.get(s) || "DIY recipe")}</a>`).join("");
}

/** Paints of one step: chips joined by "+", each with its amount and a Swap button when editable. */
function paintBlock(st, editable) {
  if (!st.paints.length) return "";
  const lines = [];
  const body = st.paints.map(k => {
    const r = resolvePaint(st.id, k);
    const w = wasLine(r);
    if (w.text) lines.push(`<div class="was">${w.text}</div>`);
    if (w.flag) lines.push(`<div class="was flag">${w.flag}</div>`);
    const swap = editable && byId ? `<button class="btn small" data-swap="${st.id}|${esc(k)}" aria-label="Swap ${esc(r.paint.name)}">Swap</button>` : "";
    return `<span class="pp">${chip(r.paint, mine(r), otherBrand(r))}<span class="amt" data-amt-show="${st.id}|${esc(k)}">${esc(amountOf(st, k))}</span>${swap}</span>`;
  }).join('<span class="op">+</span>');
  const mix = st.mix ? '<span class="op">equal parts</span>' : "";
  return `<div class="paints"><div class="chain">${body}${mix}</div>${lines.join("")}${recipeLinks(st.paints, !editable)}</div>`;
}

/** Row of technique chips for one step, or "" when it names none. @created Claude (claude-opus-5-5), 2026-12-20 */
function techniqueRow(st) {
  const known = (st.techniques || []).filter(k => Object.hasOwn(TECHNIQUES, k));
  if (!known.length) return "";
  return `<ul class="techs" aria-label="Techniques">${known.map(k => `<li class="tech" title="${esc(TECHNIQUES[k].about)}">${esc(TECHNIQUES[k].label)}</li>`).join("")}</ul>`;
}

const vurl = t => { const [base, frag] = VIDEO.split("#"); return `${base}${base.includes("?") ? "&" : "?"}t=${t}s${frag ? "#" + frag : ""}`; };
const vlink = (t, label) => VIDEO && t != null ? `<a class="tc-link" href="${esc(vurl(t))}" target="_blank" rel="noopener" title="Open the video at ${fmt(t)}">${label || fmt(t)}</a>` : "";

// ---------- Images (static, found by name) ----------

const imgOk = new Map();
const imgUrl = id => `sets/${slug}/Images/${id}.webp`;
function probe(id) {
  if (!imgOk.has(id)) imgOk.set(id, new Promise(res => { const im = new Image(); im.onload = () => res(true); im.onerror = () => res(false); im.src = imgUrl(id); }));
  return imgOk.get(id);
}

async function renderThumb(st) {
  const box = document.getElementById("thumb-" + st.id);
  if (!box) return;
  box.innerHTML = swatchCard(stepPaints(st), st.id, st.area);
  if (await probe(st.id) && box.isConnected) {
    box.classList.add("has-img");
    box.innerHTML = `<img src="${imgUrl(st.id)}" alt="Reference for ${st.id}" loading="lazy">`;
  }
}

// Sidebar: the latest step image in the phase, the cover on the paint list, else a swatch card.
let sideToken = 0;
async function renderSideFigure(view) {
  const tok = ++sideToken;
  const ph = PHASES.find(p => p.id === view);
  const steps = ph ? ph.steps : STEPS();
  $("#bigFigure").innerHTML = swatchCard(steps.flatMap(stepPaints), "", "");
  $("#figCap").textContent = ph ? `Paints in phase ${PHASES.indexOf(ph) + 1}` : "Every paint in this guide";
  if (ph) {
    const ok = await Promise.all(steps.map(st => probe(st.id)));
    const last = ok.lastIndexOf(true);
    if (tok !== sideToken || last < 0) return;
    $("#bigFigure").innerHTML = `<img src="${imgUrl(steps[last].id)}" alt="Step ${steps[last].id}">`;
    $("#figCap").textContent = `After step ${steps[last].id}`;
  } else if (await probe("cover") && tok === sideToken) {
    $("#bigFigure").innerHTML = `<img src="${imgUrl("cover")}" alt="The finished model">`;
    $("#figCap").textContent = "The finished model";
  }
}

// ---------- Views ----------

function renderNav(current) {
  const items = [`<button data-go="paints" aria-current="${current === "paints"}"><span class="num">·</span><span class="lbl">Paint list</span><span class="tick"></span></button><div class="sep"></div>`]
    .concat(PHASES.map((ph, i) => `<button data-go="${ph.id}" aria-current="${current === ph.id}"><span class="num">${i + 1}</span><span class="lbl">${esc(ph.short)}</span><span class="tick">${ph.steps.filter(st => done[st.id]).length}/${ph.steps.length}</span></button>`));
  $("#stepNav").innerHTML = items.join("");
}

/**
 * Every paint the set uses after swaps and conversion, deduped by catalogue id, in order of first use.
 * @created Claude (claude-opus-5-5), 2026-12-16
 */
function collectPaints() {
  const map = new Map();
  for (const st of STEPS()) for (const k of st.paints) {
    const r = resolvePaint(st.id, k);
    const id = r.paint.id || "key:" + k;
    if (!map.has(id)) map.set(id, { ...r, keys: [], steps: [] });
    const e = map.get(id);
    if (!e.keys.includes(k)) e.keys.push(k);
    if (!e.steps.includes(st.id)) e.steps.push(st.id);
  }
  return [...map.values()];
}

/** Paint Rack's "Paste a list": catalogue paints only, since Paint Rack can't match anything else. @created Claude (claude-opus-5-5), 2026-12-16 */
function toPasteList(list) { return list.filter(e => inCatalog(e.paint)).map(e => pasteLine(e.paint)).join("\n"); }

/** @created Claude (claude-opus-5-5), 2026-12-16 */
function toCsv(list) {
  // A leading = + - @ would run as a formula in a spreadsheet, so it gets a quote mark first.
  const q = v => { if (/^[=+\-@]/.test(v)) v = "'" + v; return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
  const rows = list.map(e => [e.paint.name, e.paint.brand, e.paint.range, e.paint.code, "#" + e.paint.hex, e.steps.join(" ")].map(v => q(String(v || ""))).join(","));
  return ["name,brand,range,code,hex,steps", ...rows].join("\n") + "\n";
}

/** @created Claude (claude-opus-5-5), 2026-12-16 */
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderPaintList() {
  const list = collectPaints();
  const groups = rack
    ? [["Paints", "", () => true]]
    : [["Paints", "The guide's paints as written.", () => true]];
  const html = groups.map(([title, blurb, test]) => {
    const rows = list.filter(test).map(e => {
      const w = wasLine(e);
      const swap = byId ? `<button class="btn small" data-swap="*|${esc(e.keys.join(","))}" aria-label="Swap ${esc(e.paint.name)}">Swap</button>` : "<span></span>";
      const was = `<span class="was">${w.text || "As written"}${w.flag ? `<span class="was flag" style="display:block">${w.flag}</span>` : ""}${recipeLinks(e.keys)}</span>`;
      return `<div class="rack-row${mine(e) ? " is-swapped" : otherBrand(e) ? " is-other" : ""}">${chip(e.paint, mine(e), otherBrand(e))}${was}<span class="used">${e.steps.join(", ")}</span>${swap}</div>`;
    }).join("");
    return rows ? `<section class="rack-group"><h3>${esc(title)}</h3>${blurb ? `<p class="legend">${esc(blurb)}</p>` : ""}${rows}</section>` : "";
  }).join("");
  const others = list.filter(otherBrand);
  const otherNote = others.length ? ` ${esc([...new Set(others.map(otherBrand))].join(" and "))} swaps are marked (${others.length} of ${list.length}).` : "";
  const skipped = list.filter(e => !inCatalog(e.paint)).length;
  $("#main").innerHTML = `<div class="panel">
    <div><div class="eyebrow">Before you start</div><h2 tabindex="-1">Paint list</h2>
    <p class="summary">Every paint in this guide${currentBrand() !== ORIGINALS ? `, in ${esc(currentBrand())}` : ""}.${otherNote} The codes on the right are the steps that use each paint.</p></div>
    ${html}
    <section><h3>Take the list with you</h3>
      <div class="export">
        <button class="btn" data-export="copy">Copy for Paint Rack</button>
        <button class="btn" data-export="txt">Download TXT</button>
        <button class="btn" data-export="csv">Download CSV</button>
        <span class="legend" id="exportMsg" role="status"></span>
      </div>
      <p class="legend">The copied list pastes into Paint Rack's "Paste a list".${skipped && rack ? ` ${skipped} paint${skipped === 1 ? " isn't" : "s aren't"} in Paint Rack's catalogue, so the copy and TXT leave ${skipped === 1 ? "it" : "them"} out.` : ""}</p>
    </section>
    ${byId ? `<section class="import"><h3>Use your own paints</h3>
      <p class="legend">Download the template: it has one line per paint, in the guide's order. Replace a line with your paint's name or code, then paste or open the file here. A line left as is, blank, or "-" keeps that paint. Each replacement applies to every step that uses the paint.</p>
      <div class="export">
        <button class="btn" data-import="template">Download template</button>
        <label class="btn">Open file<input type="file" accept=".txt,text/plain" class="sr-only" id="importFile"></label>
      </div>
      <textarea id="importText" rows="6" placeholder="Paste your list here" aria-label="Your paint list, one per line"></textarea>
      <div id="importPreview"></div>
      <div class="export"><button class="btn primary" data-import="apply" disabled>Apply swaps</button><span class="legend" id="importMsg" role="status"></span></div>
    </section>` : ""}
    <div class="stepnav"><span></span>${PHASES.length ? `<button class="btn" data-go="${PHASES[0].id}">Start phase 1</button>` : ""}</div>
  </div>`;
}

function meterHtml() {
  const b = store.bytes(), ratio = Math.min(1, b / MAX_BYTES);
  return `<div class="meter${ratio >= WARN_RATIO ? " warn" : ""}" title="Note space used"><span style="width:${Math.round(ratio * 100)}%"></span></div><span class="mine-msg" data-mine-size>${Math.round(ratio * 100)}% of this guide's note space used</span>`;
}

/** Note box, amount inputs and size meter for one step. @created Claude (claude-opus-5-5), 2026-12-16 */
function renderNotes(st) {
  const mine = notes.steps[st.id] || {};
  const amounts = st.paints.map(k => {
    const r = resolvePaint(st.id, k);
    return `<label class="amt-row"><span>${esc(r.paint.name)}</span><input type="text" data-amt="${st.id}|${esc(k)}" value="${esc(mine.amounts?.[k] || "")}" placeholder="${esc(st.amounts?.[k] || "Amount")}" maxlength="60"></label>`;
  }).join("");
  const open = mine.note || (mine.amounts && Object.keys(mine.amounts).length);
  return `<details class="mine"${open ? " open" : ""}><summary>Your notes${mine.note ? " (1)" : ""}</summary><div class="mine-body">
    <textarea data-note="${st.id}" aria-label="Your note for step ${st.id}" maxlength="1000" placeholder="What worked, what to change next time">${esc(mine.note || "")}</textarea>
    ${amounts}
    <div data-mine-meter>${meterHtml()}</div><span class="mine-msg err" data-mine-err="${st.id}" role="status"></span>
  </div></details>`;
}

function renderPhase(i) {
  const ph = PHASES[i];
  const general = ph.tips && ph.tips.length ? `<section><h3>Throughout this phase</h3><ul class="general">${ph.tips.map(t => `<li><span class="tn">${esc(t.n)}</span>${vlink(t.t)}<p>${esc(t.p)}</p></li>`).join("")}</ul></section>` : "";
  const steps = ph.steps.map(st => `<li class="sub${done[st.id] ? " is-done" : ""}" id="sub-${st.id}">
      <div class="sub-fig" id="thumb-${st.id}"></div>
      <div class="sub-body">
        <div class="sub-top"><span class="sub-id">${st.id}</span><h4 class="sub-title">${esc(st.title)}</h4>${vlink(st.t)}</div>
        ${techniqueRow(st)}
        ${paintBlock(st, true)}
        <div class="sub-meta"><b>Where:</b> ${esc(st.area)}</div>
        ${st.tips && st.tips.length ? `<ul class="sub-tips">${st.tips.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
        ${st.note ? `<div class="note">${md(st.note)}</div>` : ""}
        ${renderNotes(st)}
        <label class="sub-done"><input type="checkbox" data-done="${st.id}" ${done[st.id] ? "checked" : ""}> Done</label>
      </div>
    </li>`).join("");
  const prev = i > 0 ? `<button class="btn" data-go="${PHASES[i - 1].id}">Previous: ${esc(PHASES[i - 1].short)}</button>` : `<button class="btn" data-go="paints">Paint list</button>`;
  const next = i < PHASES.length - 1 ? `<button class="btn" data-go="${PHASES[i + 1].id}">Next: ${esc(PHASES[i + 1].short)}</button>` : "<span></span>";
  const watch = VIDEO && ph.start != null ? `<a class="watch" href="${esc(vurl(ph.start))}" target="_blank" rel="noopener">Watch <span class="tc">${fmt(ph.start)}${ph.end != null ? ` to ${fmt(ph.end)}` : ""}</span></a>` : "";

  $("#main").innerHTML = `<div class="panel">
    <div class="step-head">
      <div><div class="eyebrow">Phase ${i + 1} of ${PHASES.length} · ${ph.steps.length} steps</div><h2 tabindex="-1">${esc(ph.title)}</h2><p class="summary">${esc(ph.summary)}</p></div>
      ${watch}
    </div>
    ${general}
    <section><h3>Steps</h3><ol class="subs">${steps}</ol></section>
    <div class="stepnav">${prev}${next}</div>
  </div>`;
  ph.steps.forEach(renderThumb);
}

function renderBrandPicker() {
  const sel = $("#brand");
  if (!rack) {
    sel.innerHTML = "<option>Original paints</option>";
    sel.disabled = true;
    $("#rackMsg").hidden = false;
    $("#rackMsg").textContent = "Paint Rack's paint list didn't load here, so the guide shows its original paints. Brand conversion and swaps work on the live site.";
    return;
  }
  const cur = currentBrand();
  const label = b => b === SET.suggestedBrand ? `${b} (suggested)` : b;
  sel.innerHTML = rack.brands.map(b => `<option value="${esc(b)}"${b === cur ? " selected" : ""}>${esc(label(b))}</option>`).join("")
    + `<option value="${ORIGINALS}"${cur === ORIGINALS ? " selected" : ""}>Original paints</option>`;
  sel.disabled = false;
}

let currentView = null;
function go(view, push) {
  const i = PHASES.findIndex(ph => ph.id === view);
  const v = i >= 0 ? view : "paints";
  currentView = v;
  renderNav(v);
  if (i >= 0) renderPhase(i); else renderPaintList();
  renderSideFigure(v);
  if (push) { try { history.replaceState(null, "", "#" + v); } catch {} }
}
const rerender = () => go(currentView, false);

// ---------- Importing the user's own paint list ----------

// The guide's paint keys in set.json order: line N of an imported list maps to PAINT_KEYS[N - 1].
const paintKeys = () => Object.keys(PAINTS);
/**
 * Template line for one guide paint: the paint the guide shows now (your set-wide swap, else the brand conversion), written
 * so the matcher reads it back to the same paint. Leaving a line as is keeps it; writing the guide's own paint swaps back.
 */
const templateLine = k => { const p = resolvePaint("", k).paint; return p.id && byId?.has(p.id) ? pasteLine(p) : p.name; };

/** @created Claude (claude-opus-5-5), 2026-12-16 */
function toTemplate() {
  return [`# ${SET.title}: the guide's paints as shown now${currentBrand() !== ORIGINALS ? ` (converted to ${currentBrand()})` : ""}, one per line, in order.`, "# Replace a line with your paint's name or code. Leave it as is, blank, or \"-\" to keep it. Lines starting with # are ignored."]
    .concat(paintKeys().map(templateLine)).join("\n") + "\n";
}

/**
 * Reads a pasted list against the guide's paints by position. Lines starting with # don't count; a blank, "-" or
 * unchanged template line keeps that paint. Returns one row per changed or unreadable line, plus lines past the end.
 * @created Claude (claude-opus-5-5), 2026-12-16
 */
function parseImport(text) {
  const keys = paintKeys(), brand = currentBrand();
  const lines = text.split(/\r?\n/).filter(l => !l.trim().startsWith("#"));
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const rows = [];
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (i >= keys.length) { if (line) rows.push({ n: i + 1, line, extra: true }); return; }
    const k = keys[i];
    if (!line || line === "-" || norm(line) === norm(templateLine(k))) return;
    const hit = resolveName(line, rack.catalog, brand !== ORIGINALS ? brand : null);
    rows.push({ n: i + 1, key: k, line, paint: hit?.paint || null, guess: !!hit?.guess });
  });
  return rows;
}

let importRows = [];
function renderImportPreview() {
  importRows = parseImport($("#importText").value);
  const ok = importRows.filter(r => r.paint);
  $("#importPreview").innerHTML = importRows.length ? `<div class="import-rows">${importRows.map(r => r.extra
    ? `<div class="import-row"><span class="n">${r.n}</span><span class="was flag">"${esc(r.line)}": the guide has only ${paintKeys().length} paints, so this line is skipped</span></div>`
    : `<div class="import-row"><span class="n">${r.n}</span><span class="was">${esc(originalOf(r.key).name)} →</span>${r.paint ? chip(r.paint) + (r.guess ? '<span class="was flag">Best guess, check it</span>' : "") : `<span class="was flag">"${esc(r.line)}" isn't in Paint Rack's catalogue, skipped</span>`}</div>`).join("")}</div>` : "";
  $('[data-import="apply"]').disabled = !ok.length;
  $("#importMsg").textContent = importRows.length ? `${ok.length} swap${ok.length === 1 ? "" : "s"} ready` : "";
}

function applyImport() {
  const ok = importRows.filter(r => r.paint);
  const r = save(n => { for (const row of ok) n.swaps[row.key] = row.paint.id; });
  if (!r.ok) { $("#importMsg").textContent = "Notes are full for this guide. Trim a note, then apply again."; return; }
  rerender();
  $("#importMsg").textContent = `Applied ${ok.length} swap${ok.length === 1 ? "" : "s"}. Undo one with its Swap button and Reset.`;
}

// ---------- Saving the user's changes ----------

function save(fn) {
  const r = store.update(fn);
  if (r.ok) notes = store.get();
  document.querySelectorAll("[data-mine-meter]").forEach(m => { m.innerHTML = meterHtml(); });
  return r;
}

// Pending saves, keyed by field; flushNotes runs them at once when the page is hidden or left.
const timers = {};
function flushNotes() {
  for (const [key, t] of Object.entries(timers)) { clearTimeout(t.id); delete timers[key]; t.run(); }
}
function onNoteInput(el) {
  const key = el.dataset.note ? "n" + el.dataset.note : "a" + el.dataset.amt;
  if (timers[key]) clearTimeout(timers[key].id);
  const run = () => {
    const [stepId, paintKey] = (el.dataset.note || el.dataset.amt).split("|");
    const r = save(n => {
      const e = (n.steps[stepId] ||= {});
      if (el.dataset.note) e.note = el.value;
      else (e.amounts ||= {})[paintKey] = el.value.trim();
    });
    const err = document.querySelector(`[data-mine-err="${stepId}"]`);
    if (err) err.textContent = r.ok ? "" : "Notes are full for this guide. Trim a note to save this change.";
    if (r.ok && el.dataset.amt) {
      const st = STEPS().find(s => s.id === stepId);
      const show = document.querySelector(`[data-amt-show="${stepId}|${paintKey}"]`);
      if (show) show.textContent = amountOf(st, paintKey);
    }
  };
  timers[key] = { run, id: setTimeout(() => { delete timers[key]; run(); }, 400) };
}

// ---------- Swap dialog ----------

const dlg = $("#swapDlg");
const swap = { stepId: null, keys: [], sel: null };

/** Paint picker for one step's paint, or for a paint everywhere when opened from the paint list. @created Claude (claude-opus-5-5), 2026-12-16 */
function openSwapDialog(stepId, keys) {
  const owner = stepId === "*" ? STEPS().find(st => st.paints.includes(keys[0])) : STEPS().find(st => st.id === stepId);
  if (!owner || !PAINTS[keys[0]]) return;
  swap.stepId = stepId === "*" ? null : stepId;
  swap.keys = keys;
  swap.return = document.activeElement;
  const r = resolvePaint(owner.id, keys[0]);
  swap.sel = r.paint.id;
  swap.lab = r.original.lab || rgbToLab(hexToRgb(hexOf(r.original.hex)));
  $("#swapTitle").textContent = `Swap ${r.paint.name}`;
  $("#swapScope").hidden = !swap.stepId;
  dlg.querySelector('input[name="scope"][value="step"]').checked = true;
  $("#swapMsg").textContent = "Closest colours to the guide's paint come first.";
  $("#swapQ").value = "";
  renderSwapList();
  dlg.showModal();
  $("#swapQ").focus();
}

// Search text per catalogue paint, built once.
const searchText = new WeakMap();
const textOf = p => { if (!searchText.has(p)) searchText.set(p, norm(`${p.name} ${p.brand} ${p.range} ${p.code}`)); return searchText.get(p); };
let swapTimer = 0;

function renderSwapList() {
  const q = norm($("#swapQ").value);
  const ranked = rack.catalog
    .filter(p => !q || textOf(p).includes(q))
    .map(p => ({ p, d: deltaE(swap.lab, p.lab) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 80);
  $("#swapList").innerHTML = ranked.length ? ranked.map(({ p, d }) => `<button type="button" class="swap-row" role="option" data-pick="${esc(p.id)}" aria-selected="${p.id === swap.sel}">
      <span class="dot${p.metal ? " metal" : ""}" style="background-color:#${hexOf(p.hex)}"></span>${brandBadge(p.brand)}
      <span><span class="nm">${esc(p.name)}</span> <span class="cd">${esc(p.code || "")} ${esc(p.range)}</span></span>
      <span class="de">ΔE ${d.toFixed(1)}</span></button>`).join("")
    : '<p class="legend" style="padding:10px">No paints match.</p>';
}

function applySwap(reset) {
  const scope = swap.stepId && dlg.querySelector('input[name="scope"]:checked').value === "step" ? "step" : "set";
  const r = save(n => {
    for (const k of swap.keys) {
      if (scope === "step") {
        const e = (n.steps[swap.stepId] ||= {});
        if (reset) delete e.swaps?.[k]; else (e.swaps ||= {})[k] = swap.sel;
      } else if (reset) delete n.swaps[k];
      else n.swaps[k] = swap.sel;
    }
  });
  if (!r.ok) { $("#swapMsg").textContent = "Notes are full for this guide. Trim a note, then swap again."; return; }
  dlg.close();
  const y = window.scrollY, ret = swap.return?.dataset?.swap;
  rerender();
  window.scrollTo(0, y);
  const btn = ret && document.querySelector(`[data-swap="${CSS.escape(ret)}"]`);
  if (btn) btn.focus({ preventScroll: true });
}

// ---------- Paint mode ----------

let FLAT = [];
const pm = { idx: 0, token: 0, lock: null, touchX: null };
const pmEl = $("#paintMode");

/** @created Claude (claude-opus-5-5), 2026-12-16 */
function openPaintMode() {
  const pi = PHASES.findIndex(ph => ph.id === currentView);
  const pool = FLAT.map((f, i) => ({ f, i })).filter(o => pi < 0 || o.f.pi === pi);
  if (!pool.length) return;
  pm.idx = (pool.find(o => !done[o.f.st.id]) || pool[0]).i;
  pmEl.hidden = false;
  $(".wrap").inert = true;
  document.body.style.overflow = "hidden";
  renderPM();
  pmEl.focus();
  wake(true);
}

/** @created Claude (claude-opus-5-5), 2026-12-16 */
function closePaintMode() {
  pmEl.hidden = true;
  $(".wrap").inert = false;
  document.body.style.overflow = "";
  pm.token++;
  wake(false);
  go(PHASES[FLAT[pm.idx].pi].id, true);
  $("#pmOpen").focus();
}

/** @created Claude (claude-opus-5-5), 2026-12-16 */
function renderPM() {
  const { st, pi } = FLAT[pm.idx];
  const ph = PHASES[pi];
  const first = ph.steps[0] === st, last = pm.idx === FLAT.length - 1;
  const mine = notes.steps[st.id]?.note;
  $("#pmTop").innerHTML = `<span class="eyebrow">Phase ${pi + 1} of ${PHASES.length} · ${esc(ph.short)}</span><span class="pm-count">${pm.idx + 1} / ${FLAT.length}</span><button class="btn" data-pm-close>Close</button>`;
  $("#pmBar").style.width = `${(pm.idx + 1) / FLAT.length * 100}%`;
  const general = ph.tips && ph.tips.length ? `<details${first ? " open" : ""}><summary>Phase tips</summary><ul>${ph.tips.map(t => `<li><b>${esc(t.n)}.</b> ${esc(t.p)}</li>`).join("")}</ul></details>` : "";
  $("#pmInfo").innerHTML = `
    <div class="pm-head"><span class="pm-id">${st.id}</span><h2 class="pm-title">${esc(st.title)}</h2></div>
    ${techniqueRow(st)}
    <section><h3>Paints</h3>${st.paints.length ? paintBlock(st, false) : '<p class="pm-where">No paint in this step</p>'}</section>
    <section><h3>Where</h3><p class="pm-where">${esc(st.area)}</p></section>
    ${st.tips && st.tips.length ? `<section><h3>How</h3><ol class="pm-tips">${st.tips.map(t => `<li>${esc(t)}</li>`).join("")}</ol></section>` : ""}
    ${st.note ? `<div class="note">${md(st.note)}</div>` : ""}
    ${mine ? `<section><h3>Your note</h3><p class="pm-mine">${esc(mine)}</p></section>` : ""}
    <div class="pm-row">${vlink(st.t, st.t != null ? `Watch at ${fmt(st.t)}` : "")}<label class="sub-done pm-done"><input type="checkbox" id="pmDone" ${done[st.id] ? "checked" : ""}> Done</label></div>
    ${general}`;
  $("#pmInfo").scrollTop = 0;
  const dots = ph.steps.map(y => {
    const i = FLAT.findIndex(f => f.st === y);
    return `<button class="pm-dot${done[y.id] ? " is-done" : ""}" data-pm-jump="${i}" aria-current="${i === pm.idx}" aria-label="Step ${y.id}: ${esc(y.title)}">${y.id}</button>`;
  }).join("");
  $("#pmFoot").innerHTML = `<button class="btn" data-pm-step="-1" ${pm.idx === 0 ? "disabled" : ""}>Previous</button><div class="pm-dots">${dots}</div><button class="btn primary" data-pm-step="1">${last ? "Finish" : "Next"}</button>`;
  if (!pmEl.contains(document.activeElement)) pmEl.focus();
  loadStage(st);
}

/** @created Claude (claude-opus-5-5), 2026-12-16 */
async function loadStage(st) {
  const tok = ++pm.token;
  $("#pmStage").innerHTML = `${swatchCard(stepPaints(st), st.id, st.area, true)}<span class="pm-fallback">No photo for ${st.id}</span>`;
  if (await probe(st.id) && tok === pm.token) $("#pmStage").innerHTML = `<img src="${imgUrl(st.id)}" alt="Reference for ${st.id}">`;
}

function pmStep(d) {
  const n = pm.idx + d;
  if (n >= FLAT.length) { closePaintMode(); return; }
  if (n < 0) return;
  pm.idx = n;
  renderPM();
}

// Keep the screen awake while painting, where the browser allows it.
async function wake(on) {
  try {
    if (on && navigator.wakeLock) {
      const lock = await navigator.wakeLock.request("screen");
      // Paint mode may have closed while the request was pending.
      if (pmEl.hidden) await lock.release(); else pm.lock = lock;
    } else if (!on && pm.lock) { await pm.lock.release(); pm.lock = null; }
  } catch {}
}

// ---------- Done ticks (this browser only) ----------

const DONE_KEY = () => `painting-guides-done-${slug}`;
function loadDone() { try { const v = JSON.parse(localStorage.getItem(DONE_KEY()) || "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; } }
function setDone(id, on) {
  if (on) done[id] = true; else delete done[id];
  try { localStorage.setItem(DONE_KEY(), JSON.stringify(done)); } catch {}
}

// ---------- Events ----------

function wireEvents() {
  document.addEventListener("click", async e => {
    const goBtn = e.target.closest("[data-go]");
    if (goBtn) {
      const v = goBtn.dataset.go, fromNav = !!goBtn.closest("#stepNav");
      go(v, true);
      // Bring the new view's top into sight (on phones the nav sits above it), and put focus back where the rebuilt buttons are.
      if (window.matchMedia("(max-width: 820px)").matches || $("#main").getBoundingClientRect().top < 0) $("#main").scrollIntoView({ block: "start" });
      const target = fromNav ? $(`#stepNav [data-go="${v}"]`) : $("#main h2");
      if (target) target.focus({ preventScroll: true });
      return;
    }
    const sw = e.target.closest("[data-swap]");
    if (sw) { const [stepId, keys] = sw.dataset.swap.split("|"); openSwapDialog(stepId, keys.split(",")); return; }
    const pick = e.target.closest("[data-pick]");
    if (pick) { swap.sel = pick.dataset.pick; $("#swapList").querySelectorAll("[data-pick]").forEach(b => b.setAttribute("aria-selected", String(b === pick))); return; }
    const ex = e.target.closest("[data-export]");
    if (ex) {
      const list = collectPaints(), msg = $("#exportMsg");
      const base = `${slug}-paints${currentBrand() !== ORIGINALS ? "-" + currentBrand().toLowerCase().replace(/[^a-z0-9]+/g, "-") : ""}`;
      if (ex.dataset.export === "copy") {
        try { await navigator.clipboard.writeText(toPasteList(list)); msg.textContent = "Copied. Paste it into Paint Rack's \"Paste a list\"."; }
        catch { msg.textContent = "Couldn't copy. Use Download TXT instead."; }
      } else if (ex.dataset.export === "txt") download(base + ".txt", toPasteList(list) + "\n", "text/plain");
      else download(base + ".csv", toCsv(list), "text/csv");
    }
    const im = e.target.closest("[data-import]");
    if (im?.dataset.import === "template") download(`${slug}-paint-template.txt`, toTemplate(), "text/plain");
    else if (im?.dataset.import === "apply") applyImport();
  });
  $("#main").addEventListener("input", e => { if (e.target.id === "importText") renderImportPreview(); });
  $("#main").addEventListener("change", async e => {
    if (e.target.id !== "importFile" || !e.target.files[0]) return;
    $("#importText").value = await e.target.files[0].text();
    e.target.value = "";
    renderImportPreview();
  });
  $("#swapQ").addEventListener("input", () => { clearTimeout(swapTimer); swapTimer = setTimeout(renderSwapList, 80); });
  $("#swapCancel").addEventListener("click", () => dlg.close());
  // Enter in the search box would submit the form and close the dialog; it only filters.
  dlg.querySelector("form").addEventListener("submit", e => e.preventDefault());
  window.addEventListener("pagehide", flushNotes);
  // A logo that fails to load swaps to the text badge and is not retried.
  document.addEventListener("error", e => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.classList.contains("brand-badge")) return;
    brokenLogos.add(img.getAttribute("src"));
    img.outerHTML = brandBadge(img.dataset.brand);
  }, true);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushNotes(); });
  $("#swapOk").addEventListener("click", () => applySwap(false));
  $("#swapReset").addEventListener("click", () => applySwap(true));

  $("#main").addEventListener("input", e => { if (e.target.matches("[data-note], [data-amt]")) onNoteInput(e.target); });
  $("#main").addEventListener("change", e => {
    if (!e.target.matches("[data-done]")) return;
    setDone(e.target.dataset.done, e.target.checked);
    e.target.closest(".sub").classList.toggle("is-done", e.target.checked);
    renderNav(currentView);
  });
  $("#brand").addEventListener("change", e => {
    const v = e.target.value;
    const r = save(n => { if (v === (SET.suggestedBrand || ORIGINALS)) delete n.brand; else n.brand = v; });
    if (!r.ok) {
      e.target.value = currentBrand();
      $("#rackMsg").hidden = false;
      $("#rackMsg").textContent = "Notes are full for this guide, so the brand couldn't be saved. Trim a note, then pick the brand again.";
      return;
    }
    rerender();
  });
  window.addEventListener("hashchange", () => go(location.hash.slice(1), false));

  $("#pmOpen").addEventListener("click", openPaintMode);
  pmEl.addEventListener("click", e => {
    if (e.target.closest("[data-pm-close]")) return closePaintMode();
    // Buttons are rebuilt on each slide, so focus moves to the matching new button.
    const refocus = sel => { if (pmEl.hidden) return; const el = pmEl.querySelector(sel); (el && !el.disabled ? el : pmEl).focus(); };
    const step = e.target.closest("[data-pm-step]");
    if (step) { const d = step.dataset.pmStep; pmStep(Number(d)); refocus(`[data-pm-step="${d}"]`); return; }
    const jump = e.target.closest("[data-pm-jump]");
    if (jump) { pm.idx = Number(jump.dataset.pmJump); renderPM(); refocus(`[data-pm-jump="${pm.idx}"]`); }
  });
  pmEl.addEventListener("change", e => {
    if (e.target.id !== "pmDone") return;
    setDone(FLAT[pm.idx].st.id, e.target.checked);
    const dot = pmEl.querySelector(`[data-pm-jump="${pm.idx}"]`);
    if (dot) dot.classList.toggle("is-done", e.target.checked);
    renderNav(currentView);
  });
  document.addEventListener("keydown", e => {
    if (pmEl.hidden || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Escape") closePaintMode();
    else if (e.key === "ArrowRight") { e.preventDefault(); pmStep(1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); pmStep(-1); }
    else if (e.key === "d" || e.key === "D") $("#pmDone").click();
  });
  document.addEventListener("visibilitychange", () => { if (!pmEl.hidden && document.visibilityState === "visible") wake(true); });
  $("#pmStage").addEventListener("pointerdown", e => { pm.touchX = e.pointerType === "mouse" ? null : e.clientX; });
  $("#pmStage").addEventListener("pointerup", e => {
    if (pm.touchX === null) return;
    const dx = e.clientX - pm.touchX;
    pm.touchX = null;
    if (Math.abs(dx) > 50) pmStep(dx < 0 ? 1 : -1);
  });
}

// ---------- Start ----------

(async () => {
  try { SET = await loadSet(slug); } catch (e) { showNotFound(!!e.missing || !/^[a-z0-9-]+$/.test(slug)); return; }
  PHASES = SET.phases;
  PAINTS = SET.paints;
  VIDEO = SET.source && SET.source.timecodes && isWebUrl(SET.source.url) ? SET.source.url : null;
  FLAT = PHASES.flatMap((ph, pi) => ph.steps.map(st => ({ st, pi })));
  store = createNotesStore(slug);
  notes = store.get();
  done = loadDone();

  document.title = `${SET.title} · Painting Guides`;
  $("#eyebrow").textContent = SET.model || "";
  $("#title").textContent = SET.title;
  if (SET.source) $("#source").innerHTML = `Based on ${esc(SET.source.credit)}, ${isWebUrl(SET.source.url) ? `<a href="${esc(SET.source.url)}" target="_blank" rel="noopener">${esc(SET.source.title)}</a>` : esc(SET.source.title)}${SET.source.length ? ` (${esc(SET.source.length)})` : ""}`;

  [rack, RECIPES] = await Promise.all([loadPaintRack(), loadRecipeTitles()]);
  if (rack) {
    byId = new Map(rack.catalog.map(p => [p.id, p]));
  }
  renderBrandPicker();
  $("#pmOpen").hidden = !FLAT.length;
  wireEvents();
  go(location.hash.slice(1) || "paints", false);
})();
