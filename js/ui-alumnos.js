// Pantalla "Todos los alumnos" y los carteles de alumno nuevo, backup y ajustes.

import { crearAlumno } from "./ficha.js";
import { probarConexion } from "./ia.js";
import { descargarBackup, escribirLS, leerLS, LS_KEYS, restaurarBackup, validarBackup } from "./storage.js";
import { boton, clonar, diaDeHoy, DIAS_SEMANA, diasDesde, el, ESPORADICO, normalizarTexto, TODOS_LOS_DIAS } from "./utils.js";

let busqueda = "";
let arrastrado = null;

export function logo(className) {
  const svg = document.getElementById("logo").content.firstElementChild.cloneNode(true);
  svg.setAttribute("class", className);
  return svg;
}

export function selectorDeDia(valor, attrs = {}) {
  return el("select", attrs, TODOS_LOS_DIAS.map((d) =>
    el("option", { value: d.id, selected: d.id === valor }, d.id === ESPORADICO ? "Esporádico (sin día fijo)" : d.nombre)));
}

// ---------- Pantalla ----------

export function vistaAlumnos(app) {
  const hoy = diaDeHoy();
  const coincide = (a) => normalizarTexto(a.nombre).includes(normalizarTexto(busqueda));
  const archivados = app.estado.alumnos.filter((a) => a.archivado && coincide(a));
  const dias = diasDesde(leerLS(LS_KEYS.ULTIMO_BACKUP) || "");
  const faltaBackup = app.estado.alumnos.length > 0 && (dias === null || dias >= 7);

  const ficha = (a) => el("a", {
    className: "alumno", href: `#/${a.id}`, draggable: "true",
    onDragstart: (ev) => {
      arrastrado = a.id;
      ev.dataTransfer.effectAllowed = "move";
      ev.dataTransfer.setData("text/plain", a.nombre);
    },
    onDragend: () => (arrastrado = null)
  }, a.nombre);

  const zona = (dia, className, ...hijos) => el("section", {
    className, "aria-label": dia.nombre,
    onDragover: (ev) => {
      if (!arrastrado) return;
      ev.preventDefault();
      ev.currentTarget.classList.add("zona--encima");
    },
    onDragleave: (ev) => {
      if (!ev.currentTarget.contains(ev.relatedTarget)) ev.currentTarget.classList.remove("zona--encima");
    },
    onDrop: (ev) => {
      ev.preventDefault();
      ev.currentTarget.classList.remove("zona--encima");
      const sobre = ev.target.closest(".alumno");
      const antesDe = [...ev.currentTarget.querySelectorAll(".alumno")].indexOf(sobre);
      if (arrastrado) mover(app, arrastrado, dia, antesDe);
    }
  }, ...hijos);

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
      boton("boton", ["Backup", faltaBackup && el("span", { className: "pastilla" }, "hacer uno")], () => dialogoBackup(app)),
      boton("boton", "Ajustes", () => abrirAjustes(app))),
    el("div", { className: "semana" }, DIAS_SEMANA.map((dia) => {
      const fichas = lista(dia);
      return zona(dia, `dia ${dia.id === hoy ? "dia--hoy" : ""}`,
        el("h2", null, dia.nombre),
        fichas.length > 0 ? fichas : el("p", { className: "dia__vacio" }, busqueda ? "Ninguno" : "Sin alumnos fijos"));
    })),
    zona(esporadicos, "esporadicos",
      el("div", { className: "esporadicos__cabeza" }, el("h2", null, esporadicos.nombre), el("span", null, "Arrastralo a un día y pasa a ser fijo")),
      el("div", { className: "esporadicos__lista" }, lista(esporadicos))),
    archivados.length > 0 && el("details", { className: "archivados", open: Boolean(busqueda) },
      el("summary", null, `Archivados (${archivados.length})`),
      el("div", { className: "esporadicos__lista" }, archivados.map((a) => el("a", { className: "alumno", href: `#/${a.id}` }, a.nombre)))));
}

function mover(app, id, dia, antesDe) {
  const alumno = app.alumno(id);
  const mismoDia = alumno.dia === dia.id;
  const mensaje = mismoDia ? "" : `${alumno.nombre} ${dia.id === ESPORADICO ? "pasa a esporádico" : `pasa al ${dia.nombre.toLowerCase()}`}`;
  app.cambiar(() => {
    const orden = app.delDia(dia.id);
    const lugar = antesDe === -1 ? orden.length : antesDe;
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
    el("p", null, "Al dictar, a Google le llega lo que decís, el nombre de pila y el día de tus alumnos, y las canciones del que está abierto. Lo que escribís a mano en Datos no se manda."),
    el("div", { className: "dialogo__botones" }, el("button", { type: "submit", className: "boton boton--listo" }, "Guardar y probar")),
    aviso));
}
