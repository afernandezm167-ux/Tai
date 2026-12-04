#!/usr/bin/env node
/*
 * Reorganiza la lectura de cada tema (estudio/temas/*.json) por PUNTOS en lugar de por
 * páginas del PDF: el punto 1 con todos sus subapartados (1.1, 1.2…), después el 2, etc.
 * En los temas que se estructuran con números romanos (I.1, I.2) cada punto es un romano.
 *
 * Cada entrada de `reading` queda como { page, pageEnd, label, text }:
 *   page / pageEnd → páginas del PDF de origen que cubre el punto.
 *
 * Uso:  node scripts/reorganizar-apuntes.cjs --dry     (solo muestra el índice resultante)
 *       node scripts/reorganizar-apuntes.cjs           (escribe los JSON)
 * Después: node scripts/preparar-local.cjs
 */
const fs = require("node:fs");
const path = require("node:path");
const F = require("../assets/formato.js");

const dir = path.join(__dirname, "..", "estudio", "temas");
const dry = process.argv.includes("--dry");
const only = process.argv.filter(a => /^[IV]+\.\d+(-ENS)?$/.test(a));
const verbose = process.argv.includes("--v");

const BULLET = /^([•·▪◦●]|[–—]|-)\s+/;
const NUMLINE = /^(\d+(?:\.\d+)*)(?:\.|\))?\s+\S/;
const ROMANLINE = /^[IVXL]+\.\s+\S/;

// Texto de las páginas → unidades (un bloque lógico cada una) con su página de origen.
function toUnits(reading) {
  const units = [];
  reading.forEach((r, pi) => {
    const pageNo = r.page;
    for (const raw of r.text.split(/\r?\n[ \t]*\r?\n/)) {
      const para = raw.replace(/\s+$/, "");
      if (!para.trim()) continue;
      if (/[│├└┌┐┘]/.test(para) || /\+[-=]{4,}\+/.test(para)) { units.push({ text: para, page: pageNo, pre: true, firstInPara: true }); continue; }
      const lines = para.split("\n");
      let cur = null, first = true;
      for (const line of lines) {
        const t = line.trim();
        if (!t) continue;
        const startsBlock = BULLET.test(t) || NUMLINE.test(t) || ROMANLINE.test(t);
        if (cur === null) cur = { text: line, page: pageNo, firstInPara: first };
        else if (startsBlock) { units.push(cur); first = false; cur = { text: line, page: pageNo, firstInPara: false }; }
        else cur.text += "\n" + line;
      }
      if (cur) units.push(cur);
    }
    // El texto de una página puede continuar en la siguiente: se une si la frase queda cortada.
  });
  // Unir frases cortadas entre páginas.
  const out = [];
  for (const u of units) {
    const prev = out[out.length - 1];
    if (prev && u.firstInPara && u.page !== prev.page && !prev.pre && !u.pre &&
        !/[.:;!?)”"»\]]\s*$/.test(prev.text) && /^[a-záéíóúñ(]/.test(u.text.trim()) &&
        !BULLET.test(prev.text.trim()) === !BULLET.test(prev.text.trim()) && prev.text.length > 40) {
      prev.text += " " + u.text.trim();
      prev.pageEnd = u.page;
      continue;
    }
    out.push(u);
  }
  return out;
}

function classifyUnits(units) {
  return units.map(u => (u.pre ? { type: "pre" } : F.classify(u.text.split("\n").join(" "))));
}

// Eventos: títulos que marcan el inicio de un punto.
function findEvents(units, cls, mode) {
  const ev = [];
  cls.forEach((c, i) => {
    // Líneas de índice con puntos guía y número de página: no son títulos.
    const flat = units[i].text.replace(/\s+/g, " ").trim();
    if (/(\.\s){3,}\d*\s*$/.test(flat) || (flat.length < 90 && /\s\d{1,3}$/.test(flat) && /^\d+\.\s/.test(flat))) return;
    if (mode !== "roman" && c.type !== "heading" && c.type !== "pre" && c.type !== "bullet") {
      const t = units[i].text.replace(/\s+/g, " ").trim();
      const m = t.match(/^(\d+(?:\.\d+)+)\.?\s+(?=[A-ZÁÉÍÓÚÑ])/);
      if (m) { ev.push({ i, n: Number(m[1].split(".")[0]), title: titleOf(t.slice(m[0].length)), depth: m[1].split(".").length, num: m[1] }); return; }
    }
    if (c.type !== "heading") {
      // Título de primer nivel pegado a una tabla o a un texto que no reconocemos: candidato débil.
      if (mode !== "roman" && c.type !== "bullet" && c.type !== "pre") {
        const t = units[i].text.replace(/\s+/g, " ").trim();
        const m = t.match(/^(\d{1,2})\.\s+(?=[A-ZÁÉÍÓÚÑ])/);
        if (m && t.length > 40) ev.push({ i, n: Number(m[1]), title: titleOf(t.slice(m[0].length)), depth: 1, num: m[1], weak: true, full: t.slice(m[0].length) });
      }
      return;
    }
    if (mode === "roman") { if (c.roman) ev.push({ i, n: c.num, title: c.title, depth: 0 }); return; }
    if (c.roman) return;
    ev.push({ i, n: Number(c.num.split(".")[0]), title: c.title, depth: c.depth, num: c.num });
  });
  return ev;
}

// Índices (sumarios) al principio: ≥4 títulos seguidos con muy poco texto entre ellos.
function markToc(units, ev) {
  const gap = k => {
    if (k + 1 >= ev.length) return Infinity;
    let len = 0;
    for (let j = ev[k].i; j < ev[k + 1].i; j++) len += units[j].text.length;
    return len;
  };
  let k = 0;
  const toc = new Set();
  while (k < ev.length) {
    let j = k;
    while (j + 1 < ev.length && !ev[j].weak && !ev[j + 1].weak && gap(j) < 130 && ev[j + 1].n === ev[j].n + 1 && ev[j].depth === 1) j++;
    if (j - k + 1 >= 4) for (let x = k; x <= j; x++) toc.add(x);
    k = j + 1;
  }
  return toc;
}

function pickMain(ev, tocSet, tocTitles) {
  // Secuencia numérica: n == cur+1 (o un salto confirmado por los siguientes), o reinicio en 1.
  const accepted = [];
  let cur = 0;
  const hasSub = ev.filter((x, j) => !tocSet.has(j) && x.depth >= 2).length >= 5;
  for (let k = 0; k < ev.length; k++) {
    if (tocSet.has(k)) continue;
    const e = ev[k];
    if (e.depth === 1) {
      // Un «n.» suelto puede ser un elemento de lista: solo cuenta si coincide con el índice
      // del tema o si le siguen subapartados n.1, n.2… (en temas sin subapartados, si es título claro).
      const t = tocTitles.get(e.n);
      const key = (e.full || e.title || "").toLowerCase();
      const byToc = t && key.startsWith(t.toLowerCase().slice(0, 30));
      const bySub = ev.slice(k + 1, k + 8).some(x => x.n === e.n && x.depth >= 2 && x.i - e.i <= 15);
      const colonLead = /^[^.]{1,80}:\s/.test(e.full || e.title || "");
      const supported = byToc || (bySub && !colonLead) || (!hasSub && !e.weak && !colonLead);
      if (!supported) continue;
      if (e.n === cur) continue;
      if (e.weak && e.n !== cur + 1) continue;
      if (e.n !== cur + 1 && !(e.n === 1 && cur >= 2) && !(e.n > cur + 1 && e.n <= cur + 3)) continue;
      if (t && e.weak) e.title = t;
      accepted.push(e); cur = e.n; continue;
    }
    const nextN = (() => { for (let x = k + 1; x < ev.length; x++) if (!tocSet.has(x)) return ev[x].n; return null; })();
    if (e.n === cur) continue;
    if (e.n === cur + 1) { accepted.push(e); cur = e.n; continue; }
    if (e.n > cur + 1 && e.n <= cur + 3 && (nextN === null || nextN >= e.n)) { accepted.push(e); cur = e.n; continue; }
    if (e.n === 1 && cur >= 2 && e.depth >= 1 && (nextN === null || nextN >= 1)) { accepted.push(e); cur = 1; continue; }
  }
  return accepted;
}

function romanAccept(ev) {
  const acc = [];
  for (const e of ev) if (e.n === "I") acc.push(e);
  return acc;
}

function titleOf(s) { const sp = F.splitTitle(s); return shorten(sp ? sp[0] : s, 70); }
function shorten(s, n = 90) { s = s.replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s; }

function buildSections(doc, id) {
  const units = toUnits(doc.reading);
  const cls = classifyUnits(units);
  const romanCount = cls.filter(c => c.type === "heading" && c.roman).length;
  const mode = romanCount >= 6 ? "roman" : "num";
  const ev = findEvents(units, cls, mode);
  const strongEv = ev.map((e, k) => k);
  const toc = mode === "num" ? markToc(units, ev) : new Set();
  const tocTitles = new Map();
  ev.forEach((e, k) => { if (toc.has(k) && e.depth === 1 && !e.weak) tocTitles.set(e.n, e.title); });
  const acc = mode === "num" ? pickMain(ev, toc, tocTitles) : romanAccept(ev);

  // Títulos de los puntos: de los índices o de títulos de primer nivel.
  const titles = new Map();
  ev.forEach((e, k) => { if (e.depth === 1 && !titles.has(e.n)) titles.set(e.n, e.title); });
  if (mode === "num") ev.forEach((e, k) => { if (toc.has(k) && e.depth === 1 && !titles.has(e.n)) titles.set(e.n, e.title); });

  // El índice del tema se descarta: lo sustituye la lista de puntos.
  const dropped = new Set();
  ev.forEach((e, k) => {
    if (!toc.has(k)) return;
    dropped.add(e.i);
    if (toc.has(k - 1) === false && e.i > 0 && /^(índice|contenido|sumario|tabla de contenidos?)\s*$/i.test(units[e.i - 1].text.trim())) dropped.add(e.i - 1);
  });

  const sections = [];
  // En los temas con romanos, el título «n. …» que precede al «I.» abre el punto.
  const starts = acc.map(e => {
    if (mode !== "roman" || e.i === 0) return e.i;
    const c = cls[e.i - 1];
    return c && c.type === "heading" && !c.roman && c.depth === 1 ? e.i - 1 : e.i;
  });
  const bounds = mode === "roman" ? [0, ...starts.slice(1)] : [0, ...starts.filter(s => s > 0)];
  const uniq = [...new Set(bounds)];
  for (let b = 0; b < uniq.length; b++) {
    const from = uniq[b], to = b + 1 < uniq.length ? uniq[b + 1] : units.length;
    const chunk = units.slice(from, to).filter((u, k) => !dropped.has(from + k));
    if (!chunk.length) continue;
    const ev0 = mode === "roman" ? acc.find(e => e.i >= from && e.i < to) : acc.find(e => e.i === from);
    let label;
    if (mode === "roman" && ev0) {
      // Cada documento del tema (los romanos reinician en «I.») es un punto; se numera por orden.
      const head = chunk.length ? F.classify(chunk[0].text.replace(/\s+/g, " ")) : null;
      const t = head && head.type === "heading" && !head.roman && head.depth === 1 ? head.title : ev0.title;
      const letters = t.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, "");
      const upperRatio = letters ? letters.replace(/[^A-ZÁÉÍÓÚÑ]/g, "").length / letters.length : 0;
      const low = upperRatio > 0.6 ? t.charAt(0) + t.slice(1).toLowerCase() : t;
      label = (sections.length + 1) + ". " + shorten(low);
    } else if (ev0) {
      const t = mode === "roman" ? ev0.title : (ev0.depth === 1 ? ev0.title : titles.get(ev0.n) || ev0.title);
      label = (mode === "roman" ? ev0.n + ". " : ev0.n + ". ") + shorten(t);
    } else if (mode === "num" && acc.length && acc[0].n >= 2 && tocTitles.has(1) && b === 0) label = "1. " + shorten(tocTitles.get(1));
    else label = "Presentación";
    let text = "";
    chunk.forEach((u, k) => { text += (k ? (u.firstInPara === false ? "\n" : "\n\n") : "") + u.text; });
    const pages = chunk.flatMap(u => [u.page, u.pageEnd || u.page]);
    const strong = !ev0 || !ev0.weak;
    const prev = sections[sections.length - 1];
    // Un «punto» diminuto y poco fiable (probable lista numerada) se une al anterior.
    if (prev && ((!strong && text.length < 1200) || text.length < 150)) {
      prev.text += "\n\n" + text;
      prev.pageEnd = Math.max(prev.pageEnd, ...pages);
      continue;
    }
    sections.push({ page: Math.min(...pages), pageEnd: Math.max(...pages), label, text });
  }
  // Una presentación muy corta se une al primer punto.
  if (sections.length > 1 && sections[0].label === "Presentación" && sections[0].text.length < 500) {
    const [pre, next] = [sections[0], sections[1]];
    next.text = pre.text + "\n\n" + next.text;
    next.page = Math.min(pre.page, next.page);
    sections.shift();
  }
  return { sections, mode, tocCount: toc.size };
}

const files = fs.readdirSync(dir).filter(n => n.endsWith(".json")).sort();
let total = 0;
for (const name of files) {
  const id = name.replace(".json", "");
  if (only.length && !only.includes(id)) continue;
  const p = path.join(dir, name);
  const raw = fs.readFileSync(p, "utf8");
  const doc = JSON.parse(raw);
  const { sections, mode, tocCount } = buildSections(doc, id);
  total += sections.length;
  const before = doc.reading.reduce((a, r) => a + r.text.length, 0);
  const after = sections.reduce((a, r) => a + r.text.length, 0);
  console.log(`${id.padEnd(8)} ${String(doc.reading.length).padStart(4)} págs → ${String(sections.length).padStart(3)} puntos  [${mode}${tocCount ? ", índice ignorado" : ""}]  chars ${before} → ${after}`);
  if (dry && (verbose || only.length)) for (const s of sections) console.log(`     · ${String(s.page).padStart(3)}–${String(s.pageEnd).padEnd(3)} ${String(s.text.length).padStart(6)}  ${s.label}`);
  if (!dry) {
    doc.reading = sections;
    doc.readingPages = sections.length;
    fs.writeFileSync(p, JSON.stringify(doc, null, 2).replace(/\n/g, "\r\n") + "\r\n", "utf8");
  }
}
console.log("total de puntos:", total);
