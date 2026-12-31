// Arranque, navegación y guardado. Todo cambio pasa por `cambiar`, de a uno por vez y con Deshacer.

import { completarAlumno, prepararCambio } from "./ficha.js";
import { cargarEstado, guardar, pedirPersistencia, vigilarOtraPestana } from "./storage.js";
import { boton, clonar, el } from "./utils.js";
import { abrirAjustes, vistaAlumnos } from "./ui-alumnos.js";
import { vistaDatos } from "./ui-datos.js";
import { vistaBloque, vistaFicha } from "./ui-ficha.js";
import { vistaMarcar } from "./ui-marcar.js";
import { abrirPreguntas } from "./ui-preguntas.js";

const $ = (id) => document.getElementById(id);
let cola = Promise.resolve();
let deshacerPendiente = null;
let relojToast = 0;

export const app = {
  estado: { alumnos: [], marcas: [] },
  ruta: { vista: "alumnos", id: null, bloque: null },
  alumno: (id = app.ruta.id) => app.estado.alumnos.find((a) => a.id === id) || null,
  delDia: (dia) => app.estado.alumnos.filter((a) => a.dia === dia && !a.archivado).sort((a, b) => a.orden - b.orden),
  ir, cambiar, editarAlumno, recargar, pintar, avisar, confirmar, abrirDialogo, cerrarDialogo,
  abrirAjustes: (motivo) => abrirAjustes(app, motivo),
  abrirPreguntas: () => abrirPreguntas(app)
};

// ---------- Navegación: la dirección dice qué se ve, así funciona el botón Atrás ----------

function ir(id = null, parte = "") {
  location.hash = id ? `/${id}${parte ? `/${parte}` : ""}` : "/";
}

function leerRuta() {
  const [, id = "", parte = "", bloque = ""] = location.hash.replace(/^#/, "").split("/");
  if (!app.alumno(id)) return { vista: "alumnos", id: null, bloque: null };
  if (parte === "datos") return { vista: "datos", id, bloque: null };
  if (parte === "marcar") return { vista: "marcar", id, bloque: bloque || "ritmos" };
  return parte ? { vista: "bloque", id, bloque: parte } : { vista: "ficha", id, bloque: null };
}

const VISTAS = { alumnos: vistaAlumnos, ficha: vistaFicha, bloque: vistaBloque, datos: vistaDatos, marcar: vistaMarcar };

// Si se redibuja entre que se aprieta y se suelta el botón del mouse, el clic se pierde: mejor esperar
let apretado = false;
let pintarDespues = false;
const soltar = () => setTimeout(() => {
  apretado = false;
  if (pintarDespues) pintar();
});
addEventListener("pointerdown", () => (apretado = true), true);
for (const evento of ["pointerup", "pointercancel", "dragend"]) addEventListener(evento, soltar, true);

/** Redibuja la pantalla y conserva dónde estaba parado: lo que escribía y hasta dónde había bajado. */
function pintar() {
  if (apretado) {
    pintarDespues = true;
    return;
  }
  pintarDespues = false;
  const pantalla = $("pantalla");
  const previa = app.ruta;
  app.ruta = leerRuta();
  const mismaVista = ["vista", "id", "bloque"].every((k) => app.ruta[k] === previa[k]);
  const activo = document.activeElement;
  const foco = pantalla.contains(activo) && activo.dataset.foco;
  // Lo que estaba escribiendo se respeta; si no había tocado el campo, vale lo recién guardado
  const escrito = foco && "value" in activo && activo.value !== activo.defaultValue ? { value: activo.value, desde: activo.selectionStart, hasta: activo.selectionEnd } : null;
  const alturas = mismaVista ? [...pantalla.querySelectorAll("[data-scroll]")].map((n) => [n.dataset.scroll, n.scrollTop]) : [];
  const altura = mismaVista ? pantalla.scrollTop : 0;

  pantalla.className = `pantalla pantalla--${app.ruta.vista} ${app.ruta.bloque ? `bloque bloque--${app.ruta.bloque}` : ""}`;
  const vista = VISTAS[app.ruta.vista](app);
  // Donde se suma algo nuevo queda el mismo casillero: no se corta lo que está escribiendo o dictando, ni lo que espera de la IA
  if (mismaVista) for (const n of pantalla.querySelectorAll("[data-queda]")) vista.querySelector(`[data-queda="${n.dataset.queda}"]`)?.replaceWith(n);
  pantalla.replaceChildren(vista);
  pantalla.scrollTop = altura;
  for (const [clave, top] of alturas) {
    const n = pantalla.querySelector(`[data-scroll="${clave}"]`);
    if (n) n.scrollTop = top;
  }
  const volver = foco && mismaVista && pantalla.querySelector(`[data-foco="${CSS.escape(foco)}"]`);
  if (volver) {
    volver.focus({ preventScroll: true });
    if (escrito && volver.value !== escrito.value) volver.value = escrito.value;
    if (escrito && typeof escrito.desde === "number") volver.setSelectionRange(escrito.desde, escrito.hasta);
  }
  document.title = app.alumno() ? `${app.alumno().nombre} · Ficha de alumnos` : "Ficha de alumnos";
}

// ---------- Guardar ----------

function reflejar(ops) {
  const claves = { alumnos: "id", marcas: "key" };
  for (const o of ops) {
    const clave = claves[o.store];
    const key = o.op === "put" ? o.value[clave] : o.key;
    const lista = app.estado[o.store];
    const i = lista.findIndex((r) => r[clave] === key);
    if (o.op === "delete") lista.splice(i, 1);
    else if (i === -1) lista.push(o.value);
    else lista[i] = o.value;
  }
}

/**
 * `armar(estado)` devuelve las operaciones, calculadas sobre lo que hay en ese momento.
 * Con `mensaje` se avisa y se puede deshacer; sin mensaje guarda en silencio.
 * Devuelve true si guardó, false si no había nada que cambiar, null si falló.
 */
function cambiar(armar, mensaje = "") {
  const turno = cola.then(async () => {
    try {
      const { ops, deshacer } = prepararCambio(armar(app.estado), app.estado);
      if (ops.length === 0) return false;
      await guardar(ops);
      reflejar(ops);
      deshacerPendiente = null; // Un Deshacer viejo pisaría este cambio
      if (mensaje) {
        deshacerPendiente = deshacer;
        avisar(mensaje, { texto: "Deshacer", alTocar: volverAtras });
      } else {
        $("toast").hidden = true;
      }
      pintar();
      return true;
    } catch (err) {
      avisar(`No se pudo guardar. ${err?.message || ""}`);
      pintar();
      return null;
    }
  });
  cola = turno;
  return turno;
}

function volverAtras() {
  const ops = deshacerPendiente;
  if (ops) cambiar(() => ops).then((ok) => ok && avisar("Listo, volvió a como estaba."));
}

function editarAlumno(id, editar, mensaje = "") {
  return cambiar(() => {
    const value = clonar(app.alumno(id));
    editar(value);
    return [{ store: "alumnos", op: "put", value }];
  }, mensaje);
}

/** Vuelve a leer todo. Espera su turno, así no se cruza con algo que se está guardando. */
function recargar() {
  const turno = cola.then(async () => {
    app.estado = await cargarEstado();
    deshacerPendiente = null;
    $("toast").hidden = true;
    pintar();
  });
  cola = turno.catch(() => {});
  return turno;
}

// ---------- Avisos y carteles ----------

function avisar(texto, accion = null) {
  const toast = $("toast");
  clearTimeout(relojToast);
  toast.replaceChildren(el("span", null, texto), accion ? boton("toast__accion", accion.texto, () => {
    toast.hidden = true;
    accion.alTocar();
  }) : "");
  toast.hidden = false;
  relojToast = setTimeout(() => (toast.hidden = true), accion ? 9000 : 5000);
}

function abrirDialogo(titulo, ...contenido) {
  const dialogo = $("dialogo");
  dialogo.replaceChildren(
    el("div", { className: "dialogo__cabeza" }, el("h2", { id: "dialogo-titulo" }, titulo), boton("boton", "Cerrar", cerrarDialogo)),
    ...contenido
  );
  if (!dialogo.open) dialogo.showModal();
  dialogo.querySelector("[data-primero]")?.focus();
}

function cerrarDialogo() {
  $("dialogo").close();
}

function confirmar(titulo, texto, textoBoton, alConfirmar) {
  abrirDialogo(titulo,
    el("p", null, texto),
    el("div", { className: "dialogo__botones" },
      boton("boton boton--peligro", textoBoton, () => {
        cerrarDialogo();
        alConfirmar();
      }),
      boton("boton", "Cancelar", cerrarDialogo, { "data-primero": true })));
}

// ---------- Arranque ----------

async function iniciar() {
  try {
    app.estado = await cargarEstado();
  } catch (err) {
    $("pantalla").replaceChildren(el("div", { className: "inicio-error" },
      el("h1", null, "No se pudo abrir la ficha"),
      el("p", null, err?.message || "El navegador no dejó leer los datos."),
      el("p", null, "Tus datos no se tocaron. Cerrá las otras pestañas de la app y recargá esta.")));
    return;
  }
  app.estado.alumnos = app.estado.alumnos.map(completarAlumno);
  addEventListener("hashchange", () => {
    cerrarDialogo();
    pintar();
  });
  // Si quedó abierta de un día para el otro, al volver marca el día que corresponde
  document.addEventListener("visibilitychange", () => !document.hidden && app.ruta.vista === "alumnos" && pintar());
  vigilarOtraPestana({ alHaber: (hay) => ($("aviso-pestana").hidden = !hay), alCambiar: recargar });
  pintar();
  pedirPersistencia();
}

iniciar();
