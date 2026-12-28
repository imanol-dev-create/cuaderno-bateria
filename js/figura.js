// El dibujo de cada break y de cada ritmo, en chico y con los colores del Método.
// Los breaks van con barras, silencios y manos; los ritmos, con la cuenta arriba y un renglón para cada cosa.

import { FIGURAS } from "../data/figuras.js";
import { FIGURAS_RITMOS } from "../data/figuras-ritmos.js";

const TAMBORES = { t: "tambor", s: "tambor suave", 1: "tom1", 2: "tom2", c: "chancha" };
const Y = { barra: 4, segunda: 9.5, tambor: 31, bombo: 53 };
const ENTRE_PULSOS = 11;

const svg = (tag, attrs, ...hijos) => {
  const nodo = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [clave, valor] of Object.entries(attrs)) nodo.setAttribute(clave, valor);
  nodo.append(...hijos);
  return nodo;
};

const hechas = new Map(); // Cada figura se arma una sola vez

/** El dibujo de ese ejercicio, o null si no tiene. En chiquito va sin las manos, que no se leerían. */
export function figuraDe(ref, { manos = true } = {}) {
  const break_ = FIGURAS[ref];
  if (!break_ && !FIGURAS_RITMOS[ref]) return null;
  const clave = `${ref} ${manos}`;
  if (!hechas.has(clave)) hechas.set(clave, break_ ? dibujar(break_, manos) : dibujarRitmo(FIGURAS_RITMOS[ref]));
  return hechas.get(clave).cloneNode(true);
}

/** Lo que tienen en común los ritmos de una frase o de un bloque: el bombo entero, o el del primer pulso. Null si van mezclados. */
export function figuraDelGrupo(refs) {
  const figuras = refs.map((ref) => FIGURAS_RITMOS[ref]);
  if (figuras.some((f) => !f)) return null;
  const iguales = (de) => figuras.every((f) => de(f) === de(figuras[0]));
  const primero = (f) => f.bombo.split(" ")[0];
  if (iguales((f) => f.bombo)) {
    const tambor = [...figuras[0].tambor].map((t, i) => (t !== " " && figuras.some((f) => f.tambor[i] !== t) ? "." : t)).join("");
    return dibujarRitmo({ tambor, bombo: figuras[0].bombo });
  }
  return iguales(primero) ? dibujarRitmo({ bombo: primero(figuras[0]) }) : null;
}

const ANCHO_LUGAR = { 1: 30, 2: 20, 3: 18, 4: 16 }; // Según cuántos lugares tiene el pulso

function dibujarRitmo({ platillo = "", tambor = "", bombo = "", manos = "" }) {
  const pulsos = bombo.split(" ");
  const porPulso = pulsos[0].length;
  const paso = ANCHO_LUGAR[porPulso];
  const lugares = pulsos.flatMap((_, p) => Array.from({ length: porPulso }, (__, i) => ({ p, i, letra: p * (porPulso + 1) + i, x: 10 + p * (porPulso * paso + 8) + i * paso })));
  const partes = [];
  let y = 12;

  for (const { p, i, x } of lugares) {
    if (i === 0) partes.push(svg("text", { x, y }, p + 1));
    else if (i * 2 === porPulso) partes.push(svg("text", { class: "figura__y", x, y }, "y"));
  }
  const renglones = [[platillo, 13, dibujoDePlatillo], [tambor, 17, (t, x, alto) => dibujoDeTambor(TAMBORES[t], x, alto)], [bombo, 18, (_, x, alto) => dibujoDeBombo(x, alto)]]
    .filter(([golpes]) => /[^. ]/.test(golpes) || (golpes && /x|o/.test(platillo))); // Con platillo van siempre los tres renglones
  renglones.forEach(([golpes, alto, dibujo], r) => {
    y += alto;
    for (const { letra, x } of lugares) {
      if (golpes[letra] !== ".") partes.push(dibujo(golpes[letra], x, y));
      else if (r > 0 || renglones.length === 1) partes.push(svg("circle", { class: "figura__nada", cx: x, cy: y, r: 1.2 }));
    }
  });
  if (manos) {
    y += 21;
    for (const { letra, x } of lugares) partes.push(svg("text", { x, y }, manos[letra]));
    y -= 6;
  }
  return enSvg(lugares.at(-1).x + 10, y + 10, partes, "figura--ritmo");
}

function dibujoDePlatillo(golpe, x, y) {
  const plato = (dy) => svg("ellipse", { cy: dy, rx: 7, ry: 2.3 });
  return svg("g", { class: "figura__platillo", transform: `translate(${x} ${y})` }, ...(golpe === "o" ? [plato(3.2), svg("g", { transform: "rotate(-16)" }, plato(-3.6))] : [plato(0), svg("path", { d: "M0 -2.3V-4.6" })]));
}

function dibujar({ golpes, bombo, manos, seisillos }, conManos) {
  const porPulso = seisillos ? 6 : 4;
  const paso = seisillos ? 16 : 18;
  const pulsos = golpes.length / porPulso;
  const x = (i) => 9 + i * paso + Math.floor(i / porPulso) * ENTRE_PULSOS;
  // Las letras van en el renglón del bombo, para no ocupar tanto alto, salvo que mano y bombo toquen a la vez
  const aLaVez = [...bombo].some((b, i) => b === "b" && manos[i] !== ".");
  const yManos = aLaVez ? 77 : 57;
  const partes = [];

  for (let p = 0; p < pulsos; p++) {
    const lugares = Array.from({ length: porPulso }, (_, j) => p * porPulso + j);
    partes.push(...(seisillos ? barrasDeSeisillo : barrasYSilencios)(lugares, (i) => golpes[i] !== "." || bombo[i] === "b", x));
  }
  for (let i = 0; i < golpes.length; i++) {
    const tambor = TAMBORES[golpes[i]];
    const conBombo = bombo[i] === "b";
    if (!tambor && !conBombo) continue;
    partes.push(svg("path", { class: "figura__plica", d: `M${x(i)} ${Y.barra - 1.8}V${conBombo ? Y.bombo : Y.tambor}` }));
    if (tambor) partes.push(dibujoDeTambor(tambor, x(i), Y.tambor));
    if (conBombo) partes.push(dibujoDeBombo(x(i), Y.bombo));
    if (conManos && manos[i] !== ".") partes.push(svg("text", { x: x(i), y: yManos }, manos[i]));
  }

  const ancho = x(golpes.length - 1) + 9;
  const alto = conManos || bombo.includes("b") ? yManos + 5 : 44;
  return enSvg(ancho, alto, partes);
}

const enSvg = (ancho, alto, partes, clase = "") => svg("svg", {
  class: `figura ${clase}`, viewBox: `0 0 ${ancho} ${alto}`, width: `${ancho / 15.2}rem`, height: `${alto / 15.2}rem`, "aria-hidden": "true"
}, ...partes);

const barra = (y, desde, hasta) => svg("path", { class: "figura__barra", d: `M${desde - 0.7} ${y}H${hasta + 0.7}` });

/** Un pulso de corcheas o semicorcheas, escrito con las reglas del Método. */
function barrasYSilencios(lugares, suena, x) {
  const [a, b, , d] = lugares;
  const conSemis = suena(b) || suena(d);
  const deSemis = conSemis && (suena(a) || suena(b)); // Si no, y arranca tarde, adelante va un silencio de corchea
  const tocan = lugares.filter(suena);
  const [primera, ultima] = [tocan[0], tocan.at(-1)];
  const callan = lugares.filter((i) => !suena(i) && (deSemis || i === a));
  const partes = callan.map((i) => silencio(x(i), deSemis));
  if (tocan.length === 1 && primera !== a) partes.push(svg("path", { class: "figura__plica", d: `M${x(primera)} ${Y.barra}c1 7 8 8 5 17` }));
  if (tocan.length < 2) return partes;
  partes.push(barra(Y.barra, x(primera), x(ultima)));
  if (conSemis) {
    for (const i of tocan) {
      if (tocan.includes(i + 1)) partes.push(barra(Y.segunda, x(i), x(i + 1)));
      else if (!tocan.includes(i - 1)) partes.push(i === primera ? barra(Y.segunda, x(i), x(i) + 8) : barra(Y.segunda, x(i) - 8, x(i)));
    }
  }
  return partes;
}

/** Los seis golpes van unidos con dos barras. */
function barrasDeSeisillo(lugares, suena, x) {
  const tocan = lugares.filter(suena);
  return tocan.length < 2 ? [] : [Y.barra, Y.segunda].map((y) => barra(y, x(tocan[0]), x(tocan.at(-1))));
}

function silencio(x, deSemi) {
  const trazo = deSemi ? "M8.5 13Q17 15 23.5 4.5L11 43M4.5 25.5Q13 27.5 19.3 17.5" : "M5.5 13Q14 15 20.5 4.5L9.5 35";
  const puntos = deSemi ? [[8.5, 9.5], [4.5, 22]] : [[5.5, 9.5]];
  return svg("g", { class: "figura__silencio", transform: `translate(${x - 7} 19) scale(0.52)` },
    svg("path", { d: trazo }), ...puntos.map(([cx, cy]) => svg("circle", { cx, cy, r: 3 })));
}

function dibujoDeBombo(x, y) {
  return svg("g", { class: "figura__bombo", transform: `translate(${x} ${y})` }, svg("circle", { r: 7.6 }), svg("circle", { r: 3 }));
}

function dibujoDeTambor(clase, x, y) {
  return svg("g", { class: `figura__tambor ${clase}`, transform: `translate(${x} ${y})${clase.includes("suave") ? " scale(0.72)" : ""}` },
    ...(clase === "chancha" ? [svg("path", { class: "patas", d: "M-6 6L-7.2 11.5M6 6L7.2 11.5" })] : []),
    svg("path", { d: "M-7.6 -3V5a7.6 3.3 0 0 0 15.2 0V-3" }),
    svg("ellipse", { cy: -3, rx: 7.6, ry: 3.3 }));
}
