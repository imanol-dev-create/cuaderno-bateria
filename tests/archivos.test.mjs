import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { FIGURAS } from "../data/figuras.js";
import { METODO_DATA } from "../data/metodo-etapas.js";
import { activos } from "../js/metodo-helper.js";

const raiz = new URL("../", import.meta.url);
const TITULOS_DE = { "En el 4": 1, "Desde el 3": 2, "Compás entero": 4 }; // Cuántos pulsos ocupa cada grupo
const leer = (ruta) => readFileSync(new URL(ruta, raiz), "utf8");
const codigo = ["css", "data", "js"].flatMap((c) => readdirSync(new URL(`${c}/`, raiz)).map((f) => `${c}/${f}`));

test("index.html refresca todos los archivos, para que nunca se mezclen versiones", () => {
  const lista = [...leer("index.html").match(/const ARCHIVOS = \[([\s\S]*?)\]/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(lista.sort(), [...codigo].sort());
});

test("lo dictado nunca se interpreta como HTML, y no se borra lo del Método", () => {
  for (const ruta of [...codigo, "index.html"]) {
    assert.doesNotMatch(leer(ruta), /innerHTML|outerHTML|insertAdjacentHTML|document\.write|localStorage\.clear\(\);/, ruta);
  }
  for (const clave of leer("js/storage.js").match(/LS_KEYS = \{([\s\S]*?)\}/)[1].match(/"[^"]+"/g)) assert.match(clave, /^"cuaderno_/);
});

test("no hay claves de Google en el repositorio", () => {
  for (const ruta of [...codigo, "index.html", "README.md"]) assert.doesNotMatch(leer(ruta), /AIza[0-9A-Za-z_-]{20,}/, ruta);
});

test("se puede instalar con su ícono: los archivos existen y miden lo que dicen", () => {
  const { icons } = JSON.parse(leer("manifest.webmanifest"));
  for (const { src, sizes } of icons) {
    const png = readFileSync(new URL(src, raiz));
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src);
  }
  for (const [, ruta] of leer("index.html").matchAll(/<link [^>]*href="([^"]+)"/g)) leer(ruta);
});

test("cada break tiene su figura, y son las mismas manos que golpes", () => {
  const breaks = METODO_DATA.modulos.filter((m) => m.categoria === "Fills");
  assert.deepEqual(breaks.flatMap((m) => activos(m.items).map((it) => it.ref)).filter((ref) => !FIGURAS[ref]), []);
  for (const m of breaks) for (const it of m.items) {
    const { golpes, bombo, manos, seisillos } = FIGURAS[it.ref];
    const grupo = m.bloques.find((b) => it.n >= b.desde && it.n <= b.hasta).nombre;
    const pulsos = golpes.length / (seisillos ? 6 : 4);
    assert.equal(Boolean(seisillos), m.id === "seisillos", it.ref);
    assert.ok([1, 2, 4].includes(pulsos) && bombo.length === golpes.length && manos.length === golpes.length, it.ref);
    if (TITULOS_DE[grupo]) assert.equal(pulsos, TITULOS_DE[grupo], `${it.ref}, ${grupo}`);
    assert.match(golpes + bombo + manos, /^[ts12cbDI.]+$/);
    [...golpes].forEach((g, i) => assert.equal(g === ".", manos[i] === ".", `${it.ref}, lugar ${i + 1}`));
  }
});
