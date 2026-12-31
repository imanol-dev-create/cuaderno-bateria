// El dibujo de cada ejercicio, en chico y con los colores del Método.
// Los breaks van con barras, silencios y manos; los ritmos y los estilos, con la cuenta arriba y un renglón para cada cosa;
// la técnica, con un círculo por golpe y la letra de la mano.

import { FIGURAS } from "../data/figuras.js";
import { FIGURAS_ESTILOS } from "../data/figuras-estilos.js";
import { FIGURAS_RITMOS } from "../data/figuras-ritmos.js";
import { FIGURAS_TECNICA } from "../data/figuras-tecnica.js";

const CON_RENGLONES = { ...FIGURAS_RITMOS, ...FIGURAS_ESTILOS, ...FIGURAS_TECNICA };
const TAMBORES = { t: "tambor", s: "tambor suave", a: "tambor aro", 1: "tom1", 2: "tom2", c: "chancha" };
const Y = { barra: 4, segunda: 9.5, tambor: 31, bombo: 53 };
const ENTRE_PULSOS = 11;

const svg = (tag, attrs, ...hijos) => {
  const nodo = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [clave, valor] of Object.entries(attrs)) nodo.setAttribute(clave, valor);
  nodo.append(...hijos);
  return nodo;
};

const hechas = new Map(); // Cada figura se arma una sola vez

/** Qué suena en un ejercicio. `sil3-r67` junta dos: el platillo de ese ostinato, y el tambor y el bombo del r67. */
export function golpesDe(ref) {
  const [, nombre, ritmo] = ref.match(/^([a-z]+\d?)-(r\d+)$/) || [];
  const pulso = FIGURAS_RITMOS[`ostinato-${nombre}`]?.platillo;
  if (!pulso) return CON_RENGLONES[ref];
  const alPaso = (renglon) => (pulso.length === 4 ? renglon.replace(/[^ ]/g, "$&.") : renglon); // Los ritmos están en corcheas
  const { tambor, bombo } = FIGURAS_RITMOS[ritmo];
  return { platillo: Array(4).fill(pulso).join(" "), tambor: alPaso(tambor), bombo: alPaso(bombo) };
}

/** El dibujo de ese ejercicio, o null si no tiene. En chiquito va sin las manos, que no se leerían. */
export function figuraDe(ref, { manos = true } = {}) {
  const break_ = FIGURAS[ref];
  const figura = golpesDe(ref);
  if (!break_ && !figura) return null;
  const clave = `${ref} ${manos}`;
  if (!hechas.has(clave)) hechas.set(clave, break_ ? dibujar(break_, manos) : figura.golpes ? dibujarTecnica(figura) : dibujarRitmo(figura));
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

const ANCHO_LUGAR = { 1: 30, 2: 20, 3: 18, 4: 16, 6: 16 }; // Según cuántos lugares tiene el pulso
const VACIO = /[. |]/;

/** Dónde va cada lugar de un renglón como "xx xx | xx xx", y dónde caen las barras de compás. */
function repartir(renglon) {
  const lugares = [];
  const barras = [];
  let [x, letra, compas, pulso] = [10, 0, 0, 0];
  for (const parte of renglon.split(" ")) {
    if (parte === "|") {
      barras.push(x - 6);
      x += 14;
      compas += 1;
      pulso = 0;
    } else {
      const paso = ANCHO_LUGAR[parte.length];
      for (let i = 0; i < parte.length; i++) lugares.push({ letra: letra + i, x: x + i * paso, compas, pulso, i, porPulso: parte.length });
      x += parte.length * paso + 8;
      pulso += 1;
    }
    letra += parte.length + 1;
  }
  return { lugares, barras };
}

/** Lo que se dice arriba de cada lugar: 1 y 2 y…, o la cuenta propia del ritmo, que arranca de nuevo en cada compás. */
function dibujarCuenta(lugares, y, cuenta, acentos = "") {
  const propia = cuenta?.split(" ");
  const enCompas = (l) => lugares.filter((o) => o.compas === l.compas).indexOf(l);
  const cada = propia && lugares.length / (lugares.at(-1).compas + 1) / propia.length;
  return lugares.flatMap((l) => {
    const dice = propia ? propia[enCompas(l) / cada] : l.i === 0 ? l.pulso + 1 : l.i * 2 === l.porPulso && !l.enNegra ? "y" : undefined;
    if (dice === undefined) return [];
    return [
      ...(acentos[l.letra] === "^" ? [svg("rect", { class: "figura__marca", x: l.x - 9.5, y: y - 12, width: 19, height: 16, rx: 4 })] : []),
      svg("text", { class: /[y·]/.test(dice) ? "figura__y" : "", x: l.x, y }, dice)
    ];
  });
}

const dibujoDeBarra = (x, y) => svg("path", { class: "figura__compas", d: `M${x} 2V${y}` });

function dibujarRitmo({ platillo = "", tambor = "", bombo = "", pie = "", manos = "", cuenta, acentos }) {
  const { lugares, barras } = repartir(platillo || tambor || bombo);
  let y = 12;
  const partes = dibujarCuenta(lugares, y, cuenta, acentos);
  const renglones = [
    [platillo, 13, dibujoDePlatillo],
    [tambor, 17, (t, x, alto) => dibujoDeTambor(TAMBORES[t], x, alto)],
    [bombo, 18, (b, x, alto) => dibujoDeBombo(x, alto, b === "B")],
    [pie, 18, (_, x, alto) => dibujoDePie(x, alto)]
  ].filter(([golpes]) => /[^. |]/.test(golpes) || (golpes && /x|o/.test(platillo))); // Con hi-hat van siempre los tres renglones
  renglones.forEach(([golpes, alto, dibujo], r) => {
    y += alto;
    for (const { letra, x } of lugares) {
      if (!VACIO.test(golpes[letra])) partes.push(dibujo(golpes[letra], x, y));
      else if (r > 0 || renglones.length === 1) partes.push(svg("circle", { class: "figura__nada", cx: x, cy: y, r: 1.2 }));
    }
  });
  if (bombo.includes("B")) y += 8;
  if (manos) {
    y += bombo ? 21 : 24;
    for (const { letra, x } of lugares) if (!VACIO.test(manos[letra])) partes.push(svg("text", { x, y }, manos[letra]));
    y -= 6;
  }
  partes.push(...barras.map((x) => dibujoDeBarra(x, y + 8)));
  return enSvg(lugares.at(-1).x + 10, y + 10, partes, "figura--ritmo");
}

const FILAS = [[/[Dd]/, "D"], [/[Ii]/, "I"], [/[Bdi]/, "B"]]; // Derecha, izquierda y bombo, cada uno en su renglón
const ANCHO_GOLPE = 17;

/** Técnica: cada golpe es un círculo con su letra. Los grupos, las frases y los pasos de una escalera van en recuadros. */
function dibujarTecnica({ golpes, acentos = "", frases = "", flam = "" }) {
  const [conPasos, conGrupos] = [golpes.includes(">"), golpes.includes("[")];
  const filas = FILAS.filter(([, letra]) => (letra === "B" ? /[Bdi]/ : /[DIdi]/).test(golpes));
  const alto = flam ? 26 : acentos ? 23 : 18;
  const arriba = conPasos || conGrupos ? 0 : 14;
  const y = (fila) => arriba + (acentos ? 18 : 12) + fila * alto;
  const abajo = y(filas.length - 1) + (flam ? 19 : 11);
  const lugares = [];
  const partes = [];
  const recuadro = (desde, hasta, par) => svg("rect", { class: `figura__recuadro ${par ? "par" : ""}`, x: desde, y: arriba + 1, width: hasta - desde, height: abajo - arriba - 1, rx: 5 });

  let x = conPasos ? 3 : flam ? 14 : 1;
  let [desde, compas, pulso, i] = [0, 0, 0, 0];
  const cerrar = () => partes.push(recuadro(desde, x + 2));
  [...golpes].forEach((golpe, letra) => {
    if (golpe === " ") {
      x += flam ? 20 : 8; // Que entre la notita
      pulso += 1;
      i = 0;
    } else if (golpe === "|") {
      partes.push(dibujoDeBarra(x + 1, abajo));
      x += 2;
      compas += 1;
      pulso = -1;
    } else if (golpe === "[") {
      desde = x;
      x += 2;
    } else if (golpe === "]") {
      cerrar();
      x += 5;
    } else if (golpe === ">") {
      x -= 8;
      cerrar();
      partes.push(svg("path", { class: "figura__sigue", d: `M${x + 8} ${abajo / 2 - 5}l5 5.5l-5 5.5` }));
      x += 11;
      desde = x + 6;
    } else {
      lugares.push({ letra, golpe, x: x + ANCHO_GOLPE / 2, compas, pulso, i, porPulso: golpes.split(" ")[0].length });
      x += ANCHO_GOLPE;
      i += 1;
    }
  });
  if (conPasos) cerrar();
  let primero = 0;
  frases.split(" ").filter(Boolean).map(Number).forEach((cuantos, n) => {
    partes.push(recuadro(lugares[primero].x - 8.5, lugares[primero + cuantos - 1].x + 8.5, n % 2));
    primero += cuantos;
  });
  // En Bombo, un pulso con una negra lleva solo el número, como en el Método: la "y" aparece donde hay corcheas
  if (filas.length === 1 && filas[0][1] === "B") {
    for (const l of lugares) l.enNegra = lugares.filter((o) => o.compas === l.compas && o.pulso === l.pulso).every((o) => (o.golpe === "B") === (o.i === 0));
  }
  if (arriba) partes.push(...dibujarCuenta(lugares, 12));
  filas.forEach(([suena, letra], fila) => {
    for (const l of lugares) {
      if (suena.test(l.golpe)) partes.push(dibujoDeGolpe(letra, l.x, y(fila), acentos && (acentos[l.letra] === "^" ? "fuerte" : "suave")));
      else partes.push(svg("circle", { class: "figura__nada", cx: l.x, cy: y(fila), r: 1.2 }));
      if (flam[l.letra] === "f" && suena.test(l.golpe)) partes.push(dibujoDeFlam(l.x, y(fila), letra === "D" ? "I" : "D"));
    }
  });
  return enSvg(x + 3, abajo + 2, partes, "figura--ritmo");
}

function dibujoDeGolpe(letra, x, y, fuerza) {
  return svg("g", { class: `figura__golpe golpe--${letra} ${fuerza}`, transform: `translate(${x} ${y})` },
    svg("circle", { r: fuerza === "suave" ? 6.6 : 7.7 }),
    svg("text", { y: 3.9 }, letra),
    ...(fuerza === "fuerte" ? [dibujoDeAcento(-12.5)] : []));
}

/** La notita tachada del flam, a la izquierda de su golpe. En Técnica va también la mano que la toca, que es la otra. */
function dibujoDeFlam(x, y, mano) {
  return svg("g", { class: `figura__flam ${mano ? `flam--${mano}` : ""}`, transform: `translate(${x - 15} ${y})` },
    svg("ellipse", { cx: -1.5, cy: 4.6, rx: 3.6, ry: 2.6, transform: "rotate(-20 -1.5 4.6)" }),
    svg("path", { d: "M1.7 4V-10.5c0.5 3.4 4.2 3.7 3.4 8M-3.6 -1.4L5.8 -7.4" }),
    ...(mano ? [svg("text", { x: -1, y: 17 }, mano)] : []));
}

const dibujoDeAcento = (y) => svg("path", { d: `M-3.4 ${y - 2.6}L3.6 ${y}L-3.4 ${y + 2.6}` });

/** Hi-hat cerrado y abierto, ride, campana del ride y crash. */
function dibujoDePlatillo(golpe, x, y) {
  const plato = (dy, rx = 7, ry = 2.3) => svg("ellipse", { cy: dy, rx, ry });
  const girado = (...partes) => svg("g", { transform: "rotate(-16)" }, ...partes);
  const campana = (r) => svg("path", { d: `M${-r} -1.4a${r} ${r} 0 0 1 ${2 * r} 0` });
  const partes = {
    x: () => [plato(0), svg("path", { d: "M0 -2.3V-4.6" })],
    o: () => [plato(3.2), girado(plato(-3.6))],
    r: () => [girado(campana(2.6), plato(0.4, 7.6, 2.4))],
    c: () => [girado(campana(4.4), plato(0.4, 7.6, 2.4))],
    "!": () => [girado(plato(1, 8.6, 2.9)), svg("path", { d: "M-5.5 -4.2L-7.4 -8M0 -4.8V-9M5.5 -5.8L7.4 -9.4" })]
  };
  return svg("g", { class: `figura__platillo ${golpe === "!" ? "crash" : ""}`, transform: `translate(${x} ${y})` }, ...partes[golpe]());
}

/** El hi-hat que se pisa. */
function dibujoDePie(x, y) {
  return svg("g", { class: "figura__pie", transform: `translate(${x} ${y})` },
    svg("ellipse", { cy: -4, rx: 7, ry: 2.3 }), svg("path", { d: "M0 -1.7V3M-5 6.2L5 2.2" }));
}

function dibujar({ golpes, bombo, manos, seisillos, flam = "" }, conManos) {
  const porPulso = seisillos ? 6 : 4;
  const paso = seisillos ? 16 : 18;
  const pulsos = golpes.length / porPulso;
  const [margen, entrePulsos] = [flam[0] === "f" ? 23 : 9, ENTRE_PULSOS + (flam ? 7 : 0)]; // La notita del flam va a la izquierda del golpe
  const x = (i) => margen + i * paso + Math.floor(i / porPulso) * entrePulsos;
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
    if (flam[i] === "f") partes.push(dibujoDeFlam(x(i), Y.tambor));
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

function dibujoDeBombo(x, y, conAcento) {
  return svg("g", { class: "figura__bombo", transform: `translate(${x} ${y})` }, svg("circle", { r: 7.6 }), svg("circle", { r: 3 }), ...(conAcento ? [dibujoDeAcento(13)] : []));
}

function dibujoDeTambor(clase, x, y) {
  return svg("g", { class: `figura__tambor ${clase}`, transform: `translate(${x} ${y})${clase.includes("suave") ? " scale(0.72)" : ""}` },
    ...(clase === "chancha" ? [svg("path", { class: "patas", d: "M-6 6L-7.2 11.5M6 6L7.2 11.5" })] : []),
    svg("path", { d: "M-7.6 -3V5a7.6 3.3 0 0 0 15.2 0V-3" }),
    svg("ellipse", { cy: -3, rx: 7.6, ry: 3.3 }),
    ...(clase.includes("aro") ? [svg("path", { class: "palo", d: "M-7 0.5L9.5 -7.5" })] : []));
}
