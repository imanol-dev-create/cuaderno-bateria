// El repertorio en grande: sumar canciones (escritas, pegadas o dictadas, de a una o muchas) y corregirlas.

import { microfonoPara } from "./dictado.js";
import { deLaUltimaALaPrimera, identificarCancion, NIVELES, partirLista, sugerirCanciones, sumarCancion } from "./ficha.js";
import { separarCanciones } from "./ia.js";
import { leerLS, LS_KEYS } from "./storage.js";
import { campoDeFecha } from "./ui-fecha.js";
import { boton, el, escribirFecha, formatearFecha, hoyLocal, partirFecha } from "./utils.js";

let editando = null; // La canción que se está corrigiendo
let revision = null; // Lista para revisar antes de sumar: { alumnoId, canciones: [{ titulo, artista }] }
let sonDeAhora = false;

const esMayuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

export function repertorioGrande(app, a) {
  if (revision?.alumnoId !== a.id) revision = null;
  return [
    revision ? revisar(app, a) : sumar(app, a),
    el("div", { className: "canciones" }, deLaUltimaALaPrimera(a.repertorio).map((x) => (editando === x.cancion.id ? editarCancion(app, a, x) : cancionGrande(app, a, x))))
  ];
}

// ---------- Sumar ----------

async function agregar(app, a, canciones) {
  const fecha = sonDeAhora ? hoyLocal().slice(0, 7) : "";
  let sumadas = 0;
  const ok = await app.editarAlumno(a.id, (x) => (sumadas = canciones.filter((c) => sumarCancion(x, { ...c, fecha })).length),
    canciones.length === 1 ? `Sumaste ${canciones[0].titulo}` : `Sumaste ${canciones.length} canciones`);
  if (ok === false) app.avisar(canciones.length === 1 ? `${canciones[0].titulo} ya estaba en su repertorio.` : "Esas canciones ya estaban en su repertorio.");
  else if (ok && sumadas < canciones.length) app.avisar(`Sumaste ${sumadas}. Las otras ya estaban.`);
}

function sumar(app, a) {
  const campo = el("textarea", {
    className: "campo", rows: "1", placeholder: "Escribí, pegá o dictá una canción o muchas", "aria-label": "Sumar canciones", "data-foco": "sumar-canciones", autocomplete: "off",
    onInput: () => {
      campo.style.height = "auto";
      campo.style.height = `${campo.scrollHeight + 4}px`;
      sugerir();
    },
    onKeydown: (ev) => {
      if (ev.key !== "Enter" || ev.shiftKey) return;
      ev.preventDefault();
      enviar();
    }
  });
  const sugerencias = el("div", { className: "sugerencias" });
  const micro = microfonoPara(campo, (mensaje) => app.avisar(mensaje));
  const enviarBoton = boton("boton boton--fuerte", "Sumar", () => enviar());

  function sugerir() {
    const lista = partirLista(campo.value).length === 1 && !campo.readOnly ? sugerirCanciones(campo.value, app.alumno(), app.estado.alumnos) : [];
    sugerencias.replaceChildren(...lista.map((c) => boton("sugerencia", [c.titulo, c.artista && el("small", null, c.artista)], () => {
      vaciar();
      agregar(app, a, [{ titulo: c.titulo, artista: c.artista || "" }]);
    })));
  }

  function vaciar() {
    campo.value = "";
    campo.dispatchEvent(new Event("input")); // Vuelve a su alto y sin sugerencias
  }

  async function enviar() {
    await micro.terminar();
    const dicho = campo.value.trim();
    if (!dicho || enviarBoton.disabled) return;
    const locales = partirLista(dicho).map((t) => identificarCancion(t, "", app.estado.alumnos));
    if (locales.length === 1 && locales[0].conocida) {
      vaciar();
      agregar(app, a, locales);
      return;
    }
    let canciones = locales;
    // Lo que no se reconoce lo mira la IA: separa lo dictado de corrido y corrige los títulos
    if (locales.some((c) => !c.conocida)) {
      enviarBoton.disabled = true;
      enviarBoton.textContent = "Un segundo...";
      const res = await separarCanciones({ apiKey: leerLS(LS_KEYS.API_KEY), dicho, alumnos: app.estado.alumnos });
      if (!campo.isConnected) return; // Se fue a otra pantalla
      if (res.ok) canciones = res.canciones.map((c) => ({ ...identificarCancion(c.titulo, c.artista || "", app.estado.alumnos) }));
      else app.avisar(`${res.error} Revisá los títulos antes de sumar.`);
    }
    revision = { alumnoId: a.id, canciones };
    app.pintar();
  }

  return el("section", { className: "sumar-canciones", "data-queda": "sumar-canciones" },
    el("div", { className: "sumar-canciones__fila" }, campo, micro.boton, enviarBoton),
    sugerencias,
    casillaDeAhora());
}

function casillaDeAhora() {
  return el("label", { className: "casilla" },
    el("input", { type: "checkbox", checked: sonDeAhora, onChange: (ev) => (sonDeAhora = ev.target.checked) }),
    `Las está viendo ahora (anota ${formatearFecha(hoyLocal().slice(0, 7), true)})`);
}

function revisar(app, a) {
  const { canciones } = revision;
  const cerrar = () => {
    revision = null;
    app.pintar();
  };
  return el("section", { className: "sumar-canciones" },
    el("h2", null, canciones.length === 1 ? "¿Está bien escrita?" : `¿Están bien estas ${canciones.length}?`),
    canciones.length > 1 && el("p", null, "Van en el orden en que las vieron: la de abajo es la última y queda con el 1."),
    el("div", { className: "revision" }, canciones.map((c, i) => el("div", { className: "revision__fila" },
      el("span", null, canciones.length - i),
      el("input", { type: "text", className: "campo", value: c.titulo, "aria-label": "Canción", onInput: (ev) => (c.titulo = ev.target.value) }),
      el("input", { type: "text", className: "campo", value: c.artista, placeholder: "Artista", "aria-label": "Artista", onInput: (ev) => (c.artista = ev.target.value) }),
      boton("boton", "Sacar", () => {
        canciones.splice(i, 1);
        if (canciones.length === 0) cerrar();
        else app.pintar();
      })))),
    casillaDeAhora(),
    el("div", { className: "editor__botones" },
      boton("boton boton--listo", canciones.length === 1 ? "Sumarla" : "Sumar todas", () => {
        const listas = canciones.map((c) => ({ titulo: c.titulo.trim(), artista: c.artista.trim() })).filter((c) => c.titulo);
        revision = null;
        if (listas.length > 0) agregar(app, a, listas);
        else app.pintar();
      }, { "data-foco": "sumar-todas" }),
      boton("boton", "Cancelar", cerrar)));
}

// ---------- Cada canción ----------

function cancionGrande(app, a, { cancion: c, numero }) {
  const ponerNivel = (n) => app.editarAlumno(a.id, (x) => {
    const cancion = x.repertorio.find((y) => y.id === c.id);
    cancion.nivel = cancion.nivel === n ? 0 : n;
  });
  return el("article", { className: "tarjeta-grande cancion-grande" },
    el("span", { className: "cancion-grande__numero" }, numero),
    el("div", { className: "cancion-grande__cuerpo" },
      el("div", { className: "cancion-grande__titulo" },
        el("h2", null, c.titulo),
        el("span", null, [c.artista, formatearFecha(c.fecha, true)].filter(Boolean).join(" · "))),
      el("div", { className: "nivel" },
        [1, 2, 3, 4].map((n) => boton(`nivel__barra ${n <= c.nivel ? "llena" : ""}`, "", () => ponerNivel(n), { "aria-label": NIVELES[n], title: NIVELES[n], "aria-pressed": String(n === c.nivel), "data-foco": `${c.id}-${n}` })),
        el("strong", null, NIVELES[c.nivel] || "¿Cómo le sale?")),
      c.nota && el("p", null, esMayuscula(c.nota))),
    boton("boton boton--chico", "Editar", () => {
      editando = c.id;
      app.pintar();
    }));
}

function editarCancion(app, a, { cancion: c, lugar }) {
  const guardar = (campo, valor) => app.editarAlumno(a.id, (x) => (x.repertorio.find((y) => y.id === c.id)[campo] = valor), "Guardado");
  const campo = (id, nombre, valor, alCambiar, placeholder = "") => el("label", null, nombre, el("input", {
    type: "text", className: "campo", value: valor, placeholder, "data-foco": `${c.id}-${id}`, onChange: (ev) => alCambiar(ev.target.value.trim())
  }));
  const mover = (pasos) => app.editarAlumno(a.id, (x) => {
    const [cancion] = x.repertorio.splice(lugar, 1);
    x.repertorio.splice(lugar + pasos, 0, cancion);
  });
  return el("article", { className: "tarjeta-grande editor" },
    campo("titulo", "Canción", c.titulo, (v) => (v ? guardar("titulo", v) : app.avisar("La canción necesita un nombre."))),
    campo("artista", "Artista", c.artista, (v) => guardar("artista", v)),
    el("div", { className: "editor__fecha" }, "Cuándo la vieron", campoDeFecha({
      nombre: "Cuándo la vieron", foco: `${c.id}-fecha`, partes: ["mes", "anio"], hacenFalta: ["anio"], valor: partirFecha(c.fecha), alError: (texto) => app.avisar(texto),
      alCambiar: (v) => guardar("fecha", v ? escribirFecha(v) : "")
    })),
    campo("nota", "Aclaración", c.nota, (v) => guardar("nota", v), "le cuesta el final"),
    el("div", { className: "editor__botones" },
      boton("boton boton--fuerte", "Listo", () => {
        editando = null;
        app.pintar();
      }),
      boton("boton", "Subir", () => mover(1), { disabled: lugar === a.repertorio.length - 1 }),
      boton("boton", "Bajar", () => mover(-1), { disabled: lugar === 0 }),
      boton("boton boton--peligro", "Quitar", () => app.editarAlumno(a.id, (x) => (x.repertorio = x.repertorio.filter((y) => y.id !== c.id)), `Quitaste ${c.titulo}`))));
}
