// Pantalla "Todos los alumnos" y los carteles de alumno nuevo, backup y ajustes.

import { crearAlumno, cumpleDeLaSemana, marcasDeAlumno, sacarRetirados } from "./ficha.js";
import { probarConexion } from "./ia.js";
import { retiradosDelMetodo } from "./metodo-helper.js";
import { descargarBackup, escribirLS, leerLS, LS_KEYS, restaurarBackup, validarBackup } from "./storage.js";
import { boton, clonar, diaDeHoy, DIAS_SEMANA, diasDesde, el, ESPORADICO, normalizarTexto, TODOS_LOS_DIAS } from "./utils.js";

let busqueda = "";

export function logo(className) {
  const svg = document.getElementById("logo").content.firstElementChild.cloneNode(true);
  svg.setAttribute("class", className);
  return svg;
}

export function selectorDeDia(valor, attrs = {}) {
  return el("select", attrs, TODOS_LOS_DIAS.map((d) =>
    el("option", { value: d.id, selected: d.id === valor }, d.id === ESPORADICO ? "Esporádico (sin día fijo)" : d.nombre)));
}

/** Avisa si alguno tiene marcado algo que se borró del Método, y deja sacarlo de una. */
export function avisoRetirados(app, alumnos, enLaFicha = false) {
  const conAlgo = alumnos.map((a) => ({ a, suyos: retiradosDelMetodo(marcasDeAlumno(app.estado.marcas, a.id)) })).filter((x) => x.suyos.length > 0);
  if (conAlgo.length === 0) return null;
  const nombres = [...new Set(conAlgo.flatMap((x) => x.suyos.map((r) => r.nombre)))];
  return el("section", { className: "aviso-metodo", "aria-label": "Cambios del Método" },
    el("div", null,
      el("p", null, el("strong", null, "Ya no está en el Método: "), nombres.join(" · ")),
      !enLaFicha && el("p", null, "Lo tenían: ", conAlgo.map(({ a }, i) => [i > 0 && ", ", el("a", { href: `#/${a.id}` }, a.nombre)]))),
    boton("boton boton--fuerte", enLaFicha ? "Sacarlo de la ficha" : "Sacarlo de las fichas",
      () => app.cambiar((estado) => sacarRetirados(estado, conAlgo.map((x) => x.a.id)), "Listo, lo saqué")));
}

// ---------- Pantalla ----------

export function vistaAlumnos(app) {
  const hoy = diaDeHoy();
  const coincide = (a) => normalizarTexto(a.nombre).includes(normalizarTexto(busqueda));
  const archivados = app.estado.alumnos.filter((a) => a.archivado && coincide(a)).sort((x, y) => x.nombre.localeCompare(y.nombre));
  const dias = diasDesde(leerLS(LS_KEYS.ULTIMO_BACKUP) || "");
  const faltaBackup = app.estado.alumnos.length > 0 && (dias === null || dias >= 7);

  const ficha = (a) => el("div", { className: `alumno ${a.nombre.length > 11 ? "alumno--largo" : ""}`, dataset: { id: a.id }, onPointerdown: (ev) => empezarArrastre(app, a, ev) },
    enlace(a),
    boton("alumno__mover", icono("icono-mover"), () => dialogoMover(app, a), { "aria-label": `Cambiar de día a ${a.nombre}`, title: "Cambiar de día" }));

  const zona = (dia, className, ...hijos) => el("section", { className, "aria-label": dia.nombre, dataset: { dia: dia.id } }, ...hijos);

  const lista = (dia) => app.delDia(dia.id).filter(coincide).map(ficha);
  const esporadicos = TODOS_LOS_DIAS.at(-1);

  return el("div", { className: "alumnos" },
    el("header", { className: "alumnos__cabeza" },
      logo("alumnos__logo"),
      el("h1", null, "Ficha de alumnos"),
      el("input", {
        type: "search", className: "campo", placeholder: "Buscar alumno", "aria-label": "Buscar alumno", "data-foco": "buscar", value: busqueda,
        onInput: (ev) => {
          busqueda = ev.target.value;
          app.pintar();
        }
      }),
      boton("boton boton--fuerte", "Alumno nuevo", () => dialogoAlumnoNuevo(app)),
      boton("boton", "Preguntar", () => app.abrirPreguntas()),
      boton("boton", ["Backup", faltaBackup && el("span", { className: "pastilla" }, "hacer uno")], () => dialogoBackup(app)),
      boton("boton", "Ajustes", () => abrirAjustes(app))),
    avisoRetirados(app, app.estado.alumnos.filter((a) => !a.archivado)),
    el("div", { className: "semana", style: `--mas: ${Math.max(6, ...DIAS_SEMANA.map((d) => app.delDia(d.id).reduce((n, a) => n + (cumpleDeLaSemana(a.datos) ? 1.5 : 1), 0)))}` }, DIAS_SEMANA.map((dia) => {
      const fichas = lista(dia);
      return zona(dia, `dia ${dia.id === hoy ? "dia--hoy" : ""}`,
        el("h2", null, dia.nombre),
        dia.id === hoy && el("span", { className: "dia__hoy" }, "Hoy"),
        fichas.length > 0 ? fichas : el("p", { className: "dia__vacio" }, busqueda ? "Ninguno" : "Sin alumnos fijos"));
    })),
    zona(esporadicos, "esporadicos",
      el("div", { className: "esporadicos__cabeza" }, el("h2", null, esporadicos.nombre), el("span", null, "Para cambiar a alguien de día, arrastralo o tocá las flechitas que aparecen al pasar el mouse")),
      el("div", { className: "esporadicos__lista" }, lista(esporadicos))),
    archivados.length > 0 && el("details", { className: "archivados", open: Boolean(busqueda) },
      el("summary", null, `Archivados (${archivados.length})`),
      el("div", { className: "esporadicos__lista" }, archivados.map((a) => el("div", { className: "alumno" }, enlace(a))))));
}

/** El nombre y, si cumple esta semana, el aviso abajo. */
function enlace(a) {
  const cumple = !a.archivado && cumpleDeLaSemana(a.datos);
  return el("a", { href: `#/${a.id}`, draggable: "false" }, a.nombre,
    cumple && el("span", { className: `cumple ${cumple.hoy ? "cumple--hoy" : ""}` }, icono("icono-torta"), cumple.texto));
}
const icono = (id) => document.getElementById(id).content.firstElementChild.cloneNode(true);

/**
 * Arrastre propio, solo con el mouse. No se usa el del navegador porque Edge puede tener activado
 * abrir en otra pestaña los enlaces que se arrastran.
 */
function empezarArrastre(app, a, inicio) {
  if (inicio.button !== 0 || inicio.pointerType === "touch" || inicio.target.closest("button")) return;
  const tarjeta = inicio.currentTarget;
  const control = new AbortController();
  const escuchar = (evento, fn) => addEventListener(evento, fn, { signal: control.signal });
  let copia = null;
  let zona = null;

  const marcar = (nueva) => {
    zona?.classList.remove("zona--encima");
    zona = nueva;
    zona?.classList.add("zona--encima");
  };
  const terminar = () => {
    control.abort();
    marcar(null);
    copia?.remove();
    tarjeta.classList.remove("alumno--moviendo");
  };

  escuchar("pointermove", (ev) => {
    const dx = ev.clientX - inicio.clientX;
    const dy = ev.clientY - inicio.clientY;
    if (!copia) {
      if (Math.hypot(dx, dy) < 8) return; // Todavía puede ser un clic
      const { left, top, width, height } = tarjeta.getBoundingClientRect();
      copia = tarjeta.cloneNode(true);
      copia.classList.add("alumno--copia");
      Object.assign(copia.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
      document.body.append(copia);
      tarjeta.classList.add("alumno--moviendo");
    }
    copia.style.transform = `translate(${dx}px, ${dy}px) rotate(-2deg)`;
    marcar(document.elementFromPoint(ev.clientX, ev.clientY)?.closest("[data-dia]") || null);
  });
  escuchar("pointerup", (ev) => {
    const destino = zona;
    const sobre = document.elementFromPoint(ev.clientX, ev.clientY)?.closest(".alumno");
    const movio = Boolean(copia);
    terminar();
    if (!movio) return;
    // Soltar no tiene que contar como un clic que abre la ficha
    const frenar = (clic) => clic.preventDefault();
    addEventListener("click", frenar, { capture: true, once: true });
    setTimeout(() => removeEventListener("click", frenar, true));
    if (!destino) return;
    mover(app, a.id, TODOS_LOS_DIAS.find((d) => d.id === destino.dataset.dia), sobre?.dataset.id);
  });
  escuchar("pointercancel", terminar);
  escuchar("keydown", (ev) => ev.key === "Escape" && terminar());
}

function dialogoMover(app, a) {
  app.abrirDialogo(`¿A qué día pasa ${a.nombre}?`, el("div", { className: "elegir-dia" }, TODOS_LOS_DIAS.map((d) => {
    const actual = d.id === a.dia;
    return boton(`boton ${actual ? "boton--listo" : ""}`, d.id === ESPORADICO ? "Esporádico" : d.nombre, () => {
      app.cerrarDialogo();
      if (!actual) mover(app, a.id, d);
    }, { "aria-current": actual ? "true" : null, "data-primero": actual });
  })));
}

/** Lo pasa a ese día: antes del alumno `antesDe`, o al final si no se indica. */
function mover(app, id, dia, antesDe = null) {
  const alumno = app.alumno(id);
  const mismoDia = alumno.dia === dia.id;
  const mensaje = mismoDia ? "" : `${alumno.nombre} ${dia.id === ESPORADICO ? "pasa a esporádico" : `pasa al ${dia.nombre.toLowerCase()}`}`;
  app.cambiar(() => {
    const orden = app.delDia(dia.id);
    const encontrado = orden.findIndex((a) => a.id === antesDe);
    const lugar = encontrado === -1 ? orden.length : encontrado;
    const antes = orden.slice(0, lugar).filter((a) => a.id !== id);
    const despues = orden.slice(lugar).filter((a) => a.id !== id);
    return [...antes, app.alumno(id), ...despues].map((a, i) => ({ store: "alumnos", op: "put", value: { ...clonar(a), dia: dia.id, orden: i } }));
  }, mensaje);
}

// ---------- Carteles ----------

function dialogoAlumnoNuevo(app) {
  const nombre = el("input", { className: "campo", id: "nuevo-nombre", "data-primero": true, autocomplete: "off", required: true });
  const dia = selectorDeDia(diaDeHoy(), { className: "campo", id: "nuevo-dia" });
  const aviso = el("p", { className: "dialogo__aviso", role: "alert" });
  app.abrirDialogo("Alumno nuevo", el("form", {
    onSubmit: async (ev) => {
      ev.preventDefault();
      const texto = nombre.value.trim();
      if (!texto) return;
      if (app.estado.alumnos.some((a) => normalizarTexto(a.nombre) === normalizarTexto(texto))) {
        aviso.textContent = `Ya hay un alumno que se llama ${texto}. Sumale una inicial para distinguirlos.`;
        return;
      }
      const nuevo = crearAlumno(texto, dia.value, app.estado.alumnos);
      if (await app.cambiar(() => [{ store: "alumnos", op: "put", value: nuevo }], `Listo, sumaste a ${texto}`)) {
        app.cerrarDialogo();
        app.ir(nuevo.id);
      }
    }
  },
    el("label", { for: "nuevo-nombre" }, "Nombre"), nombre,
    el("label", { for: "nuevo-dia" }, "Día"), dia,
    aviso,
    el("div", { className: "dialogo__botones" }, el("button", { type: "submit", className: "boton boton--listo" }, "Sumar"))));
}

function textoUltimoBackup() {
  const dias = diasDesde(leerLS(LS_KEYS.ULTIMO_BACKUP) || "");
  if (dias === null) return "Todavía no hiciste ninguno.";
  return `El último fue ${dias === 0 ? "hoy" : dias === 1 ? "ayer" : `hace ${dias} días`}.`;
}

function dialogoBackup(app) {
  const aviso = el("p", { className: "dialogo__aviso", role: "alert" });
  const archivo = el("input", {
    type: "file", accept: ".json,application/json", hidden: true,
    onChange: async () => {
      const elegido = archivo.files[0];
      archivo.value = "";
      if (!elegido) return;
      const res = validarBackup(await elegido.text().catch(() => ""), app.estado);
      if (!res.ok) aviso.textContent = `${res.error} Tus datos siguen igual.`;
      else confirmarRestaurar(app, res);
    }
  });
  app.abrirDialogo("Backup",
    el("p", null, "Las fichas se guardan solo en este navegador. El backup es un archivo con una copia de todo, para tenerlo en otro lado o pasarlo a otra computadora."),
    el("p", null, el("strong", null, textoUltimoBackup())),
    el("div", { className: "dialogo__botones" },
      boton("boton boton--listo", "Guardar un backup", async () => {
        try {
          aviso.textContent = `Se descargó ${await descargarBackup()}`;
          app.pintar();
        } catch {
          aviso.textContent = "No se pudo descargar. Probá de nuevo.";
        }
      }, { "data-primero": true }),
      boton("boton", "Recuperar desde un archivo", () => archivo.click())),
    archivo, aviso);
}

function confirmarRestaurar(app, { datos, exportadoEn }) {
  const fecha = new Date(exportadoEn);
  const cuando = Number.isNaN(fecha.getTime()) ? "" : ` del ${fecha.toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" })}`;
  const cuantos = (n) => (n === 1 ? "1 alumno" : `${n} alumnos`);
  const hay = app.estado.alumnos.length;
  app.confirmar("¿Recuperar este backup?",
    `El archivo${cuando} tiene ${cuantos(datos.alumnos.length)}. ` +
    (hay ? `Reemplaza todo lo que hay ahora (${cuantos(hay)}). Antes se descarga una copia de lo actual, por las dudas.` : "Acá todavía no hay nada cargado."),
    "Recuperar", async () => {
      try {
        const copia = await restaurarBackup(datos);
        app.ir();
        await app.recargar();
        app.avisar(copia ? `Listo. Lo que había quedó en ${copia}` : "Listo, backup recuperado.");
      } catch {
        app.avisar("No se pudo recuperar. Tus datos siguen como estaban.");
      }
    });
}

export function abrirAjustes(app, motivo = "") {
  const aviso = el("p", { className: "dialogo__aviso", role: "alert" }, motivo);
  const clave = el("input", { type: "password", className: "campo", id: "clave", autocomplete: "off", "data-primero": true, value: leerLS(LS_KEYS.API_KEY) });
  app.abrirDialogo("Ajustes", el("form", {
    onSubmit: async (ev) => {
      ev.preventDefault();
      escribirLS(LS_KEYS.API_KEY, clave.value.trim());
      aviso.textContent = "Probando...";
      aviso.textContent = (await probarConexion(clave.value)).mensaje;
    }
  },
    el("label", { for: "clave" }, "Clave gratis de Google (Gemini)"), clave,
    el("p", null, "Se guarda solo en esta computadora y nunca va en el backup. ",
      el("a", { href: "https://aistudio.google.com/apikey", target: "_blank", rel: "noopener" }, "Conseguir una clave")),
    el("p", null, "Sirve para separar y corregir las canciones que dictás, completar los datos todos juntos y contestar preguntas. Para marcar el Método no hace falta."),
    el("div", { className: "dialogo__botones" }, el("button", { type: "submit", className: "boton boton--listo" }, "Guardar y probar")),
    aviso));
}
