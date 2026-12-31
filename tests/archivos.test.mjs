import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { FIGURAS } from "../data/figuras.js";
import { FIGURAS_ESTILOS } from "../data/figuras-estilos.js";
import { FIGURAS_RITMOS } from "../data/figuras-ritmos.js";
import { FIGURAS_TECNICA } from "../data/figuras-tecnica.js";
import { METODO_DATA } from "../data/metodo-etapas.js";
import { golpesDe } from "../js/figura.js";
import { bloqueDeModulo, gruposByRef } from "../js/metodo-helper.js";

const raiz = new URL("../", import.meta.url);
const DURAN = { "En el 4": 1, "Desde el 3": 2, "Compás entero": 4 }; // Cuántos pulsos ocupa cada grupo de Seisillos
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

test("cada break tiene su figura, dura lo que dice y son las mismas manos que golpes", () => {
  const breaks = METODO_DATA.modulos.filter((m) => m.categoria === "Fills");
  const todos = breaks.flatMap((m) => (m.items || m.grupos.flatMap((g) => g.items)).map((it) => [m, it]));
  assert.deepEqual(Object.keys(FIGURAS), todos.map(([, it]) => it.ref));
  for (const [m, it] of todos) {
    const { golpes, bombo, manos, seisillos } = FIGURAS[it.ref];
    const pulsos = golpes.length / (seisillos ? 6 : 4);
    const grupo = m.bloques?.find((b) => it.n >= b.desde && it.n <= b.hasta).nombre;
    const dice = Number(it.nombre.match(/^(\d) tiempos?/)?.[1]) || DURAN[grupo];
    assert.equal(Boolean(seisillos), m.id === "seisillos", it.ref);
    assert.ok([1, 2, 4].includes(pulsos) && bombo.length === golpes.length && manos.length === golpes.length, it.ref);
    if (dice) assert.equal(pulsos, dice, `${it.ref}, ${it.nombre}`);
    assert.match(golpes + bombo + manos, /^[ts12cbDI.]+$/);
    [...golpes].forEach((g, i) => assert.equal(g === ".", manos[i] === ".", `${it.ref}, lugar ${i + 1}`));
  }
});

test("la figura que se ve en cada botón de Fills es la de un pulso, y aparece en todos sus ritmos", () => {
  for (const g of METODO_DATA.modulos.find((m) => m.id === "fills").grupos) {
    const dibujo = (ref) => FIGURAS[ref].golpes.replace(/[^.]/g, "x").replace(/\./g, "-");
    assert.equal(dibujo(g.items[0].ref), g.patron, g.nombre);
    for (const it of g.items) assert.ok(dibujo(it.ref).match(/.{4}/g).includes(g.patron), `${g.nombre}, ${it.n}`);
  }
});

const refsDe = (bloque) => METODO_DATA.modulos.filter((m) => bloqueDeModulo(m) === bloque).flatMap((m) => m.items || m.grupos.flatMap((g) => g.items)).map((it) => it.ref);
const forma = (renglon) => renglon.replace(/[^ |>[\]]/g, "x"); // Dónde van los lugares, sin mirar qué suena en cada uno

test("cada ritmo y cada estilo tiene su dibujo, con todos los renglones iguales de largos", () => {
  const signos = { platillo: /^[xorc!. |]+$/, tambor: /^[tsa12c. |]+$/, bombo: /^[bB. |]+$/, pie: /^[p. |]+$/, manos: /^[DI. |]+$/, acentos: /^[\^. |]+$/ };
  for (const [figuras, bloque] of [[FIGURAS_RITMOS, "ritmos"], [FIGURAS_ESTILOS, "estilos"]]) {
    // Los ritmos de cada ostinato no están escritos: se arman con el platillo de uno y el tambor y el bombo del otro
    const ostinatos = Object.keys(figuras).filter((ref) => gruposByRef.has(ref));
    const deOstinatos = ostinatos.flatMap((ref) => gruposByRef.get(ref).items.map((it) => it.ref));
    assert.equal(deOstinatos.length, bloque === "ritmos" ? 7 * 78 : 0);
    assert.deepEqual(Object.keys(figuras).filter((ref) => !ostinatos.includes(ref)), refsDe(bloque).filter((ref) => !deOstinatos.includes(ref)));
    for (const ref of refsDe(bloque)) {
      const { cuenta, ...renglones } = golpesDe(ref);
      const largo = forma(Object.values(renglones)[0]);
      assert.match(largo, /^(x{1,4}|x{6})( \1)*( \| \1( \1)*)?$/, ref);
      for (const [nombre, renglon] of Object.entries(renglones)) {
        assert.match(renglon, signos[nombre], `${ref}, ${nombre}`);
        assert.equal(forma(renglon), largo, `${ref}, ${nombre}`);
      }
      if (cuenta) assert.equal(largo.split(" | ")[0].replaceAll(" ", "").length % cuenta.split(" ").length, 0, ref);
    }
  }
});

test("cada ejercicio de Técnica tiene su dibujo, y es el mismo que dice su nombre", () => {
  assert.deepEqual(Object.keys(FIGURAS_TECNICA).sort(), refsDe("tecnica").sort());
  const letras = (texto) => texto.toUpperCase().replace(/[^DIB]/g, "");
  for (const { ref, nombre, detalle } of METODO_DATA.modulos.filter((m) => bloqueDeModulo(m) === "tecnica").flatMap((m) => m.items || m.grupos.flatMap((g) => g.items))) {
    const { golpes, acentos, frases } = FIGURAS_TECNICA[ref];
    if (!golpes) continue;
    assert.match(golpes, /^[DIBdi. |>[\]]+$/, ref);
    if (acentos) assert.equal(forma(acentos), forma(golpes), ref);
    if (frases) assert.equal(frases.split(" ").reduce((suma, n) => suma + Number(n), 0), golpes.replace(/[ |]/g, "").length, ref);
    const manos = detalle || nombre.split(" · ").find((x) => /^[DIB]( [DIB])+$/.test(x));
    if (manos) assert.ok(letras(golpes).startsWith(letras(manos)), `${ref}, ${manos}`);
  }
});

test("el bombo que se ve en cada frase de Bombo en semis es el de todos sus ritmos, y no hay dos iguales", () => {
  const frases = METODO_DATA.modulos.find((m) => m.id === "bombo-semis").grupos.map((g) => new Set(g.items.map((it) => FIGURAS_RITMOS[it.ref].bombo.split(" ")[0])));
  assert.ok(frases.every((f) => f.size === 1));
  assert.equal(new Set(frases.flatMap((f) => [...f])).size, frases.length);
});

test("la notita del flam va solo donde hay un golpe, y justo en los ejercicios de flam", () => {
  const conFlam = Object.entries({ ...FIGURAS, ...FIGURAS_TECNICA }).filter(([, f]) => f.flam);
  const items = METODO_DATA.modulos.flatMap((m) => m.items || m.grupos.flatMap((g) => g.items.map((it) => it)));
  const queLoDicen = [...METODO_DATA.modulos.find((m) => m.id === "flam").items, ...items.filter((it) => /· .*flam/.test(it.nombre || ""))].map((it) => it.ref);
  assert.deepEqual(conFlam.map(([ref]) => ref).sort(), [...new Set(queLoDicen)].sort());
  for (const [ref, { golpes, flam }] of conFlam) {
    assert.equal(forma(flam), forma(golpes), ref);
    [...flam].forEach((f, i) => assert.ok(f !== "f" || /[^ .]/.test(golpes[i]), `${ref}, lugar ${i + 1}`));
  }
});
