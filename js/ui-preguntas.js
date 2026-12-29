// El botón "Preguntar": contesta sobre las fichas y explica cómo se hace cada cosa. No anota ni cambia nada.

import { microfonoPara } from "./dictado.js";
import { BLOQUES } from "./ficha.js";
import { responder } from "./ia.js";
import { leerLS, LS_KEYS } from "./storage.js";
import { boton, diaDeHoy, el, normalizarTexto } from "./utils.js";

// Los eligió Imanol: el panorama siempre primero. Los que terminan en "de " esperan que complete el nombre.
const DE_HOY = "¿Qué quedó sin cerrar de los alumnos de hoy?";
const DEL_ABIERTO = ["¿Qué canciones le faltan cerrar?", "¿Qué canciones me pidió?"];
const ejemplosPara = (alumno) => (alumno
  ? [`Panorama de ${alumno.nombre}`, ...DEL_ABIERTO, DE_HOY]
  : ["Panorama de ", DE_HOY, "¿A qué canciones les falta anotar cómo salen?"]);

/** Los alumnos de los que habla la pregunta, si es seguro. Si no (o si hay dos con ese nombre), null: van todas las fichas. */
function deQuienes(app, pregunta) {
  if (DEL_ABIERTO.includes(pregunta) && app.alumno()) return [app.alumno()];
  if (pregunta === DE_HOY) return app.delDia(diaDeHoy());
  const [, nombre] = normalizarTexto(pregunta).match(/^(?:dame )?(?:el |un )?panorama de (.+)$/) || [];
  if (!nombre) return null;
  const lista = app.estado.alumnos.filter((a) => !a.archivado).map((a) => ({ a, suyo: normalizarTexto(a.nombre) }));
  const iguales = lista.filter((x) => x.suyo === nombre);
  const parecidos = iguales.length > 0 ? iguales : lista.filter((x) => x.suyo.startsWith(`${nombre} `));
  return parecidos.length === 1 ? [parecidos[0].a] : null;
}

/** Lo que viene entre **asteriscos** va en negrita. Siempre como texto, nunca como HTML. */
function conNegritas(texto) {
  return texto.split(/\*\*(.+?)\*\*/).map((t, i) => (i % 2 ? el("strong", null, t) : t.replaceAll("**", "")));
}

/** Pasa la respuesta a títulos, listas y renglones. Cada título de un bloque lleva su color, el mismo de la ficha. */
function dibujarRespuesta(texto) {
  const partes = [];
  let dentro = partes; // Lo que sigue a un título va adentro de su bloque
  for (const renglon of texto.split("\n").map((r) => r.trim()).filter(Boolean)) {
    const nombre = renglon.replace(/^#+\s*|\*\*|:/g, "");
    const bloque = BLOQUES.find((b) => normalizarTexto(b.nombre) === normalizarTexto(nombre)); // A veces la IA se olvida del #
    const [, marca, punto] = renglon.match(/^([-•*]|\d+[.)])\s+(.+)$/) || [];
    if (bloque || renglon.startsWith("#")) {
      dentro = [];
      partes.push({ nombre: bloque?.nombre || nombre, clase: bloque ? `bloque--${bloque.id}` : "", dentro });
    } else if (punto) {
      dentro.push(el("p", { className: "respuesta__punto" }, el("span", null, /\d/.test(marca) ? marca : "•"), el("span", null, conNegritas(punto))));
    } else {
      dentro.push(el("p", null, conNegritas(renglon)));
    }
  }
  return partes.map((p) => (p instanceof Node ? p : el("section", { className: `respuesta__bloque ${p.clase}` }, el("h3", null, p.nombre), el("div", null, p.dentro))));
}

export function abrirPreguntas(app) {
  const previas = [];
  const respuestas = el("div", { className: "respuestas" }, ejemplosPara(app.alumno()).map((t) => boton("sugerencia", t.endsWith(" ") ? `${t.trim()}...` : t, () => {
    campo.value = t;
    if (t.endsWith(" ")) campo.focus();
    else preguntar();
  })));
  const campo = el("input", { type: "text", className: "campo", placeholder: "Preguntá algo de tus alumnos o de la app", "aria-label": "Tu pregunta", "data-primero": true, autocomplete: "off" });
  const micro = microfonoPara(campo, (mensaje) => respuestas.append(el("p", null, mensaje)));
  const enviar = el("button", { type: "submit", className: "boton boton--listo" }, "Preguntar");

  async function preguntar() {
    await micro.terminar();
    const pregunta = campo.value.trim();
    if (!pregunta || enviar.disabled) return;
    if (previas.length === 0) respuestas.replaceChildren();
    const respuesta = el("div", { className: "respuesta", role: "status" }, "Un segundo...");
    const titulo = el("p", { className: "respuestas__pregunta" }, pregunta);
    respuestas.append(titulo, respuesta);
    titulo.scrollIntoView({ block: "start" });
    enviar.disabled = true;
    const res = await responder({ apiKey: leerLS(LS_KEYS.API_KEY), pregunta, previas, estado: app.estado, alumnoActivoId: app.ruta.id, soloDe: deQuienes(app, pregunta) });
    enviar.disabled = false;
    if (!respuesta.isConnected) return; // Cerró el cartel
    if (res.faltaClave) {
      app.abrirAjustes(res.error);
      return;
    }
    respuesta.replaceChildren(...(res.ok ? dibujarRespuesta(res.respuesta) : [res.error]));
    if (res.ok) {
      previas.push({ profesor: pregunta, ia: res.respuesta });
      campo.value = "";
    }
    titulo.scrollIntoView({ block: "start" }); // Una respuesta larga se lee desde arriba
    campo.focus({ preventScroll: true });
  }

  app.abrirDialogo("Preguntar", respuestas, el("form", {
    className: "preguntar",
    onSubmit: (ev) => {
      ev.preventDefault();
      preguntar();
    }
  }, campo, micro.boton, enviar));
}
