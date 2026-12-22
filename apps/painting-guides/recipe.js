// Created by Claude (claude-opus-5-5)
// Date: 2026-12-20
//
// Renders one DIY recipe (recipe.html?recipe=<slug>) from recipes/<slug>/recipe.json. An ingredient that is itself a
// recipe opens in place. Titles, covers and "Used in" come from recipes/index.json (written by tools/build-sets.mjs).

import { RECIPE_CATEGORIES } from "./recipe-categories.js";

const $ = sel => document.querySelector(sel);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Notes allow **bold** and nothing else.
const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
const fmt = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const hexOf = h => /^[0-9a-f]{6}$/i.test(h) ? h : "808080";
const isWebUrl = u => typeof u === "string" && /^https?:\/\//i.test(u);
const recipeUrl = slug => `recipe.html?recipe=${encodeURIComponent(slug)}`;

async function getJson(url) {
  const r = await fetch(url, { cache: "no-cache" });
  if (!r.ok) throw Object.assign(new Error(r.status), { missing: r.status === 404 });
  return r.json();
}

/** Loads a recipe and, under `sub`, every recipe among its ingredients. @created Claude (claude-opus-5-5), 2026-12-20 */
async function loadRecipe(slug) {
  if (!/^[a-z0-9-]+$/.test(slug)) throw Object.assign(new Error("bad slug"), { missing: true });
  const g = await getJson(`recipes/${slug}/recipe.json`);
  await Promise.all(g.ingredients.filter(x => x.recipe).map(async x => { x.sub = await loadRecipe(x.recipe); }));
  return g;
}

const tipList = tips => tips?.length ? `<ul class="tips">${tips.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : "";
const dot = hex => hex ? `<span class="dot" style="background-color:#${hexOf(hex)}"></span>` : "<span></span>";

/** @created Claude (claude-opus-5-5), 2026-12-20 */
function ingredientRow(x) {
  const name = x.sub ? `<a class="nm" href="${recipeUrl(x.recipe)}">${esc(x.sub.title)}</a>` : `<span class="nm">${esc(x.name)}</span>`;
  return `<li>${dot(x.sub ? x.sub.hex : x.hex)}<div>
    <div class="head">${name}${x.amount ? `<span class="amt">${esc(x.amount)}</span>` : ""}${x.optional ? '<span class="badge">Optional</span>' : ""}</div>
    ${x.note ? `<p class="sub">${esc(x.note)}</p>` : ""}
    ${x.sub ? `<details><summary>Show recipe</summary>${recipeBody(x.sub)}</details>` : ""}
  </div></li>`;
}

function stepList(g, steps) {
  const video = g.source?.timecodes && isWebUrl(g.source.url) ? g.source.url : null;
  const at = t => { const u = new URL(video); u.searchParams.set("t", `${t}s`); return u.href; };
  return `<ol class="list">${steps.map((s, i) => `<li><span class="num">${i + 1}</span><div>
    <div class="head"><span class="nm">${esc(s.title)}</span>${video && s.t != null ? `<a class="tc-link" href="${esc(at(s.t))}" target="_blank" rel="noopener" title="Open the video at ${fmt(s.t)}">${fmt(s.t)}</a>` : ""}</div>
    ${tipList(s.tips)}
    ${s.note ? `<div class="note">${md(s.note)}</div>` : ""}
  </div></li>`).join("")}</ol>`;
}

/** Ingredients and steps, for the page itself and for a recipe opened inside another. @created Claude (claude-opus-5-5), 2026-12-20 */
function recipeBody(g) {
  return `<div class="body">
    <section><h3>Ingredients</h3><ul class="list">${g.ingredients.map(ingredientRow).join("")}</ul></section>
    <section><h3>Make it</h3>${stepList(g, g.make)}</section>
    <section><h3>Apply it</h3>${stepList(g, g.apply)}</section>
    ${g.note ? `<div class="note">${md(g.note)}</div>` : ""}
  </div>`;
}

/** Guides and recipes that use this one, or "" when none do. @created Claude (claude-opus-5-5), 2026-12-20 */
function usedIn(entry, index) {
  const guides = (entry?.guides || []).map(g => `<li><a href="set.html?set=${encodeURIComponent(g.slug)}#step${g.steps[0].split(".")[0]}">${esc(g.title)}</a>, step ${g.steps.join(", ")}</li>`);
  const recipes = (entry?.recipes || []).map(s => `<li><a href="${recipeUrl(s)}">${esc(index.find(r => r.slug === s)?.title || s)}</a></li>`);
  const rows = [...guides, ...recipes];
  return rows.length ? `<section><h3>Used in</h3><ul class="used">${rows.join("")}</ul></section>` : "";
}

(async () => {
  const slug = new URLSearchParams(location.search).get("recipe") || "";
  let g, index;
  try { [g, index] = await Promise.all([loadRecipe(slug), getJson("recipes/index.json").catch(() => [])]); }
  catch (e) {
    $("#title").textContent = e.missing ? "Recipe not found" : "This recipe couldn't load";
    $("#main").innerHTML = `<p>${e.missing ? "It may have been renamed." : "Its file is damaged or your connection dropped. Reload to try again."}</p><div><a class="btn" href="./">See all guides</a></div>`;
    return;
  }
  const entry = index.find(r => r.slug === slug);
  document.title = `${g.title} · Painting Guides`;
  $("#eyebrow").textContent = `DIY paints · ${RECIPE_CATEGORIES[g.category] || ""}`;
  $("#title").textContent = g.title;
  if (g.source) $("#source").innerHTML = `Based on ${esc(g.source.credit)}, ${isWebUrl(g.source.url) ? `<a href="${esc(g.source.url)}" target="_blank" rel="noopener">${esc(g.source.title)}</a>` : esc(g.source.title)}${g.source.length ? ` (${esc(g.source.length)})` : ""}`;
  $("#main").innerHTML = `<div class="result">${entry?.cover ? `<img src="recipes/${slug}/${esc(entry.cover)}" alt="The result">` : dot(g.hex)}<div><p>${esc(g.summary)}</p>${g.replaces ? `<p class="sub">Stands in for ${esc(g.replaces)}.</p>` : ""}</div></div>
    ${recipeBody(g)}${usedIn(entry, index)}`;
})();
