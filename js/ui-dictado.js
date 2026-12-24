// La barra de abajo y el cartel "Sumar a Juana": dictar, revisar y guardar. También contesta preguntas.
// El alumno queda fijo al mandar: aunque después se abra otro, lo dictado va al que estaba abierto.

import { ControladorDictado } from "./dictado.js";
import { BLOQUES, planificar } from "./ficha.js";
import { interpretar, responder } from "./ia.js";
import { guardarBorradores, leerBorradores, leerLS, LS_KEYS } from "./storage.js";
import { boton, el } from "./utils.js";

export function iniciarBarra(app) {
  const $ = (id) => document.getElementById(id);
  const texto = $("texto");
  const panel = $("panel");
  const borradores = leerBorradores();

  // Mientras el cartel está abierto: { alumnoId, turnos y preguntas: [{ profesor, ia }], acciones, tablas, cartel }
  let charla = null;
  let dueno = null; // De quién es lo que hay escrito en la barra
  let grabandoPara = null;

  const claveActual = () => app.ruta.id || "";

  function escribir(valor) {
    texto.value = valor;
    texto.style.height = "auto";
    texto.style.height = `${Math.min(texto.scrollHeight, innerHeight * 0.3)}px`;
    $("mandar").hidden = !valor.trim() && !dictado.grabando;
  }

  function guardarBorrador(clave, valor) {
    if (valor.trim()) borradores[clave] = valor;
    else delete borradores[clave];
    guardarBorradores(borradores);
  }

  const dictado = new ControladorDictado({
    onTexto: (valor) => {
      if (grabandoPara === dueno) escribir(valor);
      if (!charla) guardarBorrador(grabandoPara, valor);
    },
    onEstado: () => {
      const grabando = dictado.grabando;
      $("barra").classList.toggle("barra--grabando", grabando);
      $("dictar-texto").textContent = grabando ? "Pausa" : "Dictar";
      texto.readOnly = grabando;
      $("mandar").hidden = !texto.value.trim() && !grabando;
    },
    onError: (mensaje) => app.avisar(mensaje)
  });

  function alternarDictado() {
    if (dictado.grabando) {
      dictado.detener();
      return;
    }
    grabandoPara = dueno;
    dictado.iniciar(texto.value);
  }

  async function mandar() {
    await dictado.detenerYEsperar();
    const dicho = texto.value.trim();
    if (!dicho) return;
    if (!charla) charla = { alumnoId: app.ruta.id, turnos: [], preguntas: [], acciones: null, cartel: null };
    const mia = charla;
    escribir("");
    mostrar("pensando", dicho);

    const consulta = { apiKey: leerLS(LS_KEYS.API_KEY), estado: app.estado, alumnoActivoId: mia.alumnoId };
    const res = await interpretar({ ...consulta, texto: dicho, charla: mia.turnos });
    if (charla !== mia) return; // Lo canceló mientras pensaba
    if (!res.ok) return fallo(res, dicho);

    if (res.pregunta) {
      const contestado = await responder({ ...consulta, pregunta: dicho, previas: mia.preguntas });
      if (charla !== mia) return;
      if (!contestado.ok) return fallo(contestado, dicho);
      mia.preguntas.push({ profesor: dicho, ia: contestado.respuesta });
      // Con algo a medio guardar, la pregunta no se mete en esa charla
      if (!mia.acciones) mia.turnos.push({ profesor: dicho, ia: res.crudo });
      mostrar("respuesta", dicho);
      return;
    }

    mia.turnos.push({ profesor: dicho, ia: res.crudo });
    mia.tablas = res.tablas;
    mia.acciones = null;
    if (res.duda || res.acciones.length === 0) {
      mia.duda = res.duda || "No entendí qué anotar. ¿Me lo decís de otra forma?";
      mostrar("duda");
      return;
    }
    const plan = planear(mia, res.acciones);
    if (!plan.ok) {
      mia.duda = plan.error;
      // La pregunta la hizo la app: hay que contársela a la IA, o no entiende la respuesta
      mia.turnos.at(-1).ia = JSON.stringify({ acciones: [], duda: plan.error });
      mostrar("duda");
      return;
    }
    mia.acciones = res.acciones;
    if (plan.plan.renglones.length === 0) {
      terminar(mia); // Solo pidió abrir una ficha
      app.ir(plan.plan.abrir);
    } else {
      mostrar("propuesta");
    }
  }

  /** Lo dictado vuelve a la barra, así nunca hay que repetirlo, y se ve de nuevo lo que había antes. */
  function fallo(res, dicho) {
    if (charla.cartel) mostrar(...charla.cartel);
    else cerrar();
    escribir(dicho);
    if (res.faltaClave) app.abrirAjustes(res.error);
    else app.avisar(res.error);
  }

  const planear = (c, acciones) => planificar(acciones, {
    estado: app.estado, alumnoActivoId: c.alumnoId, tablas: c.tablas, dicho: c.turnos.map((t) => t.profesor).join(" ")
  });

  async function guardar() {
    const mia = charla;
    if (!mia?.acciones) return;
    let plan = null;
    // Se calcula de nuevo sobre lo que hay en este momento, para no pisar nada
    const ok = await app.cambiar(() => {
      const res = planear(mia, mia.acciones);
      if (!res.ok) throw new Error(res.error);
      plan = res.plan;
      return plan.ops;
    }, "Guardado");
    if (ok === null) return; // Falló: el cartel sigue abierto para reintentar
    terminar(mia);
    if (plan.abrir && plan.abrir !== app.ruta.id) app.ir(plan.abrir);
    if (!ok) app.avisar("Eso ya estaba anotado.");
  }

  function terminar(mia) {
    guardarBorrador(mia.alumnoId || "", "");
    cerrar();
  }

  function cancelar() {
    const [primero] = charla.turnos;
    const clave = charla.alumnoId || "";
    const dicho = primero?.profesor || borradores[clave] || "";
    dictado.detener();
    guardarBorrador(clave, "");
    cerrar();
    app.avisar("No se guardó nada.", dicho ? {
      texto: "Volver a ponerlo",
      alTocar: () => {
        guardarBorrador(clave, dicho);
        if (dueno === clave) escribir(dicho);
      }
    } : null);
  }

  function cerrar() {
    charla = null;
    panel.hidden = true;
    panel.replaceChildren();
    $("pantalla").inert = false;
    escribir(borradores[dueno] || "");
    actualizar();
  }

  // ---------- Cartel ----------

  function mostrar(que, dicho = charla.turnos.at(-1)?.profesor) {
    const cuerpo = { pensando: cartelPensando, duda: cartelDuda, propuesta: cartelPropuesta, respuesta: cartelRespuesta }[que]();
    if (que !== "pensando") charla.cartel = [que, dicho];
    panel.replaceChildren(el("div", { className: "panel-dictado" },
      el("div", { className: "dicho" }, el("p", null, "Vos dijiste"), el("blockquote", null, `«${dicho}»`)),
      ...cuerpo));
    panel.hidden = false;
    panel.scrollTop = 0;
    $("pantalla").inert = true;
    $("toast").hidden = true;
    actualizar(que);
    panel.querySelector("[data-primero]")?.focus();
  }

  const botonCancelar = () => boton("boton-panel", "Cancelar", cancelar);

  function cartelPensando() {
    return [el("p", { className: "panel-dictado__titulo pensando", role: "status" }, "Un segundo"), el("div", { className: "panel-dictado__botones" }, botonCancelar())];
  }

  function cartelDuda() {
    return [
      el("h1", { className: "panel-dictado__titulo", role: "alert" }, charla.duda),
      el("div", { className: "panel-dictado__botones" }, boton("boton-panel boton-panel--listo", "Contestar", hablar, { "data-primero": true }), botonCancelar())
    ];
  }

  function cartelRespuesta() {
    const mia = charla;
    const seguir = () => (mia.acciones ? mostrar("propuesta") : terminar(mia));
    return [
      el("p", { className: "respuesta", role: "status" }, mia.preguntas.at(-1).ia),
      el("div", { className: "panel-dictado__botones" },
        boton("boton-panel boton-panel--listo", mia.acciones ? "Volver a lo que ibas a guardar" : "Listo", seguir, { "data-primero": true }))
    ];
  }

  function cartelPropuesta() {
    const res = planear(charla, charla.acciones);
    if (!res.ok) {
      charla.duda = res.error;
      return cartelDuda();
    }
    const { renglones, nombres } = res.plan;
    const ids = [...new Set(renglones.map((r) => r.alumnoId))];
    const titulos = { alumno: "Alumno", datos: "Datos", ...Object.fromEntries(BLOQUES.map((b) => [b.id, b.nombre])) };
    return [
      ...ids.map((id) => {
        const suyos = renglones.filter((r) => r.alumnoId === id);
        return el("section", { className: "propuesta" },
          el("h1", { className: "panel-dictado__titulo" }, `Sumar a ${nombres[id]}`),
          ["alumno", ...BLOQUES.map((b) => b.id), "datos"].filter((b) => suyos.some((r) => r.bloque === b)).map((b) =>
            el("article", { className: `propuesta__bloque bloque--${b}` },
              el("h2", null, titulos[b]),
              el("ul", null, suyos.filter((r) => r.bloque === b).map((r) => el("li", null, el("strong", null, r.texto), r.nota && el("span", null, r.nota)))))));
      }),
      el("div", { className: "panel-dictado__botones" },
        boton("boton-panel boton-panel--listo", "Guardar", guardar, { "data-primero": true }),
        boton("boton-panel", "Corregir", hablar), botonCancelar())
    ];
  }

  /** Contestar una duda o corregir: se dicta en la misma barra. */
  function hablar() {
    if (dictado.esCompatible()) alternarDictado();
    else texto.focus();
  }

  // ---------- Barra ----------

  function actualizar(que = "") {
    const clave = claveActual();
    if (clave !== dueno) {
      if (dictado.grabando) dictado.detener();
      if (charla) {
        charla = null; // Cambió de alumno con el cartel abierto: lo dictado queda como borrador del otro
        panel.hidden = true;
        $("pantalla").inert = false;
      }
      dueno = clave;
      escribir(borradores[clave] || "");
    }
    const nombre = app.alumno()?.nombre;
    if (charla?.cartel?.[0] === "respuesta") texto.placeholder = "Preguntame otra cosa, o contame algo para anotar";
    else if (charla) texto.placeholder = charla.acciones ? "Decime qué cambio" : "Contestá acá";
    else texto.placeholder = nombre ? `Contame algo de ${nombre}` : "Alumno nuevo: Bruno, los martes, tiene batería";
    texto.setAttribute("aria-label", texto.placeholder);
    $("barra").classList.toggle("barra--pensando", que === "pensando");
    $("dictar").disabled = $("mandar").disabled = texto.disabled = que === "pensando";
  }

  $("dictar").addEventListener("click", alternarDictado);
  $("mandar").addEventListener("click", mandar);
  texto.addEventListener("pointerdown", () => dictado.grabando && dictado.detener());
  texto.addEventListener("input", () => {
    escribir(texto.value);
    if (!charla) guardarBorrador(dueno, texto.value);
  });
  texto.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter" || ev.shiftKey || ev.isComposing) return;
    ev.preventDefault();
    mandar();
  });
  addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape" || !charla || $("dialogo").open) return;
    const [visible] = charla.cartel || [];
    if (visible === "respuesta" && !charla.acciones) terminar(charla); // No había nada para guardar
    else cancelar();
  });

  $("barra").hidden = false;
  return { actualizar };
}
