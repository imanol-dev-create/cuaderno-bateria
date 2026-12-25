// El botón "Preguntar": contesta sobre las fichas y explica cómo se hace cada cosa. No anota ni cambia nada.

import { microfonoPara } from "./dictado.js";
import { responder } from "./ia.js";
import { leerLS, LS_KEYS } from "./storage.js";
import { boton, el } from "./utils.js";

const EJEMPLOS = ["¿Cuántos alumnos tengo los jueves?", "¿Quiénes tocan Flaca?", "¿Quién es el próximo que cumple años?", "¿Cómo paso a un alumno a otro día?"];

export function abrirPreguntas(app) {
  const previas = [];
  const respuestas = el("div", { className: "respuestas" }, EJEMPLOS.map((t) => boton("sugerencia", t, () => {
    campo.value = t;
    preguntar();
  })));
  const campo = el("input", { type: "text", className: "campo", placeholder: "Preguntá algo de tus alumnos o de la app", "aria-label": "Tu pregunta", "data-primero": true, autocomplete: "off" });
  const micro = microfonoPara(campo, (mensaje) => respuestas.append(el("p", null, mensaje)));
  const enviar = el("button", { type: "submit", className: "boton boton--listo" }, "Preguntar");

  async function preguntar() {
    await micro.terminar();
    const pregunta = campo.value.trim();
    if (!pregunta || enviar.disabled) return;
    if (previas.length === 0) respuestas.replaceChildren();
    const respuesta = el("p", { className: "respuesta", role: "status" }, "Un segundo...");
    respuestas.append(el("p", { className: "respuestas__pregunta" }, pregunta), respuesta);
    respuesta.scrollIntoView({ block: "nearest" });
    enviar.disabled = true;
    const res = await responder({ apiKey: leerLS(LS_KEYS.API_KEY), pregunta, previas, estado: app.estado, alumnoActivoId: app.ruta.id });
    enviar.disabled = false;
    if (!respuesta.isConnected) return; // Cerró el cartel
    if (res.faltaClave) {
      app.abrirAjustes(res.error);
      return;
    }
    respuesta.textContent = res.ok ? res.respuesta : res.error;
    if (res.ok) {
      previas.push({ profesor: pregunta, ia: res.respuesta });
      campo.value = "";
    }
    respuesta.scrollIntoView({ block: "nearest" });
    campo.focus();
  }

  app.abrirDialogo("Preguntar", respuestas, el("form", {
    className: "preguntar",
    onSubmit: (ev) => {
      ev.preventDefault();
      preguntar();
    }
  }, campo, micro.boton, enviar));
}
