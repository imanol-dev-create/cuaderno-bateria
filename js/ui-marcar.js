// Pantalla "Marcar lo que sabe": el Método completo para tildar con clics. Se guarda solo.
// Un clic: lo sabe. Otro: lo vimos, pero todavía no le sale. Otro: se borra.

import { METODO_DATA } from "../data/metodo-etapas.js";
import { BLOQUES, crearExtra, marcarMetodo, marcasDeAlumno } from "./ficha.js";
import { figuraDe, figuraDelGrupo } from "./figura.js";
import { activos, bloqueDeModulo, modulosById, obtenerEstadoEfectivo, urlMetodoParaRef, vistoDelModulo } from "./metodo-helper.js";
import { cabezaGrande } from "./ui-ficha.js";
import { boton, el } from "./utils.js";

const SIGUIENTE = { nada: "bien", bien: "proceso", proceso: "nada" };
const NOMBRE_ESTADO = { nada: "sin marcar", bien: "lo sabe", proceso: "lo vimos, pero todavía no le sale" };
// En el Método estos títulos se entienden porque está el dibujo al lado
const TITULOS = { "En el 4": "Ocupan solo el 4", "Desde el 3": "Ocupan el 3 y el 4", "Compás entero": "Ocupan todo el compás" };
const DEL_METODO = BLOQUES.filter((b) => b.id !== "repertorio");

let conAclaraciones = null; // El módulo que tiene abiertas las aclaraciones
let abierto = { alumno: null }; // Qué etapa y qué frase, bloque o figura se están marcando: { etapa: "shuffle", fills: 3 }
let dibujado = { id: null, estados: new Map() }; // Cómo estaba cada número la última vez, para que se note el que cambió

export function vistaMarcar(app) {
  const a = app.alumno();
  const bloque = DEL_METODO.find((b) => b.id === app.ruta.bloque) || DEL_METODO[0];
  const marcas = marcasDeAlumno(app.estado.marcas, a.id);
  const pestanas = el("nav", { className: "pestanas", "aria-label": "Partes del Método" }, DEL_METODO.map((b) =>
    el("a", { className: `boton boton-bloque bloque--${b.id}`, href: `#/${a.id}/marcar/${b.id}`, "aria-current": b === bloque ? "page" : null }, b.nombre)));

  const categorias = METODO_DATA.categorias
    .map((c) => ({ nombre: c.nombre, modulos: c.modulos.map((id) => modulosById.get(id)).filter((m) => bloqueDeModulo(m) === bloque.id && ejerciciosDe(m).length > 0) }))
    .filter((c) => c.modulos.length > 0);

  const vista = el("div", { className: "grande" },
    cabezaGrande(app, a, "Marcar lo que sabe", pestanas),
    el("p", { className: "leyenda tablero" },
      el("span", { className: "pad pad--bien" }, "1"), "Un clic: lo sabe",
      el("span", { className: "pad pad--proceso" }, "1"), "Dos: lo vimos, pero todavía no le sale",
      el("span", { className: "pad pad--nada" }, "1"), "Tres: se borra"),
    bloque.id === "ritmos"
      ? porEtapa(app, a, categorias.flatMap((c) => c.modulos), marcas)
      : categorias.map((c) => el("section", { className: "categoria" },
        categorias.length > 1 && el("h2", null, c.nombre),
        el("div", { className: "tablero" }, c.modulos.map((m) => tarjeta(app, a, m, marcas))))),
    fueraDelMetodo(app, a, bloque.id, marcas));
  golpear(vista, a.id);
  return vista;
}

/** Los números que cambiaron saltan como un pad al que le pegaron; si son muchos, uno detrás del otro. */
function golpear(vista, id) {
  const pads = [...vista.querySelectorAll("[data-estado]")];
  const previos = dibujado.id === id ? dibujado.estados : new Map();
  const cambiados = pads.filter((p) => previos.has(p.dataset.foco) && previos.get(p.dataset.foco) !== p.dataset.estado);
  cambiados.forEach((p, i) => {
    p.classList.add("pad--golpe");
    p.style.setProperty("--demora", `${Math.round(i * Math.min(22, 500 / cambiados.length))}ms`);
  });
  dibujado = { id, estados: new Map(pads.map((p) => [p.dataset.foco, p.dataset.estado])) };
}

/** Botones para elegir qué se marca: cada uno dice cuánto vio. Al entrar a un alumno se abre el último donde tiene algo: ahí está parado. */
function elegir(app, a, clave, opciones) {
  if (abierto.alumno !== a.id) abierto = { alumno: a.id };
  abierto[clave] ??= (opciones.findLast((o) => o.vistos > 0) || opciones[0]).id;
  return el("div", { className: `figuras ${opciones.length === 10 ? "figuras--de-a-cinco" : ""}` }, opciones.map((o) => boton(`figura-boton ${o.saben === o.total ? "figura-boton--entera" : ""}`,
    [el("span", null, o.n && el("b", null, o.n), o.nombre), o.figura, o.vistos > 0 && el("small", null, `${o.vistos} de ${o.total}`)],
    () => {
      abierto[clave] = o.id;
      app.pintar();
    }, { "aria-expanded": String(abierto[clave] === o.id), "data-foco": `elegir-${o.id}` })));
}

/** Cuántos de esos ejercicios vio y cuántos le salen. */
function contar(items, marcas) {
  const estados = items.map((it) => obtenerEstadoEfectivo(it.ref, marcas).estado);
  return { total: items.length, vistos: estados.filter((e) => e !== "nada").length, saben: estados.filter((e) => e === "bien").length };
}

/** Ritmos: las etapas arriba y, abajo, la que está abierta. */
function porEtapa(app, a, modulos, marcas) {
  const botones = elegir(app, a, "etapa", modulos.map((m) => ({ id: m.id, n: m.num, nombre: m.nombre, ...contar(ejerciciosDe(m), marcas) })));
  return el("section", { className: "categoria" },
    el("div", { className: "tarjeta elegir-etapa" }, botones),
    el("div", { className: "tablero" }, tarjeta(app, a, modulosById.get(abierto.etapa), marcas)));
}

const ejerciciosDe = (mod) => activos(mod.items || mod.grupos.flatMap((g) => g.items));

function tarjeta(app, a, mod, marcas) {
  const marcar = (pedido, mensaje) => app.cambiar((estado) => marcarMetodo(estado, a.id, { modulo: mod.id, ...pedido }), mensaje);
  const visto = vistoDelModulo(mod, marcas);
  const completo = Boolean(visto?.completo) && visto.vistos.every((v) => v.estado === "bien");

  const unPad = (item, grupo, titulo = "") => {
    const { estado, nota, heredado } = obtenerEstadoEfectivo(item.ref, marcas);
    const sinTitulo = item.nombre?.split(" · ").filter((x) => x.toLowerCase() !== titulo.toLowerCase()).join(" · "); // Sin repetir el título de arriba
    const nombre = [sinTitulo, item.detalle].filter(Boolean).join(" · ");
    const figura = figuraDe(item.ref);
    return boton(`pad pad--${estado} ${nombre ? "pad--nombre" : ""} ${figura ? "pad--figura" : ""}`, [el("b", null, item.n), nombre && el("span", null, nombre), figura],
      () => marcar({ alcance: "ritmos", grupo, numeros: [item.n], estado: SIGUIENTE[estado], nota: heredado ? "" : nota }),
      { "data-foco": item.ref, "data-estado": estado, title: NOMBRE_ESTADO[estado], "aria-label": `${item.n}${item.nombre ? ` ${item.nombre}` : ""}, ${NOMBRE_ESTADO[estado]}` });
  };

  /** Una frase o un bloque de adentro, con su propio "Todo". */
  const parte = (nombre, items, pedido, grupo) => {
    const entera = items.every((it) => obtenerEstadoEfectivo(it.ref, marcas).estado === "bien");
    return el("div", { className: "parte" },
      el("div", { className: "parte__cabeza" }, el("strong", null, TITULOS[nombre] || nombre), botonTodo(entera, `${mod.nombre}, ${TITULOS[nombre] || nombre}`, () => marcar({ ...pedido, estado: entera ? "nada" : "bien" }))),
      items[0].parte
        ? [...new Set(items.map((it) => it.parte))].map((tramo) => el("div", { className: "tramo" },
          el("p", null, tramo), el("div", { className: "pads" }, items.filter((it) => it.parte === tramo).map((it) => unPad(it, grupo, tramo)))))
        : el("div", { className: `pads ${grupo ? "pads--de-a-cuatro" : ""}` }, items.map((it) => unPad(it, grupo, nombre))));
  };

  const grupoAbierto = () => mod.grupos.find((g) => g.ref === abierto[mod.id]);

  /** Las figuras, las frases o los bloques dibujados arriba y, abajo, los ritmos del que está abierto. */
  const porGrupo = () => {
    const botones = elegir(app, a, mod.id, mod.grupos.filter((g) => activos(g.items).length > 0).map((g) => ({
      id: g.ref,
      n: mod.unidadGrupo === "figura" && g.n, // Las frases y los bloques ya lo dicen en el nombre
      nombre: g.nombre,
      figura: mod.unidadGrupo === "figura" ? figuraDe(g.items[0].ref) : figuraDelGrupo(g.items.map((it) => it.ref)),
      ...contar(activos(g.items), marcas)
    })));
    const g = grupoAbierto();
    return el("div", { className: "por-figura" }, botones, parte(g.nombre, activos(g.items), { alcance: "grupo", grupo: g.n }, g.n));
  };

  let cuerpo;
  if (mod.grupos) cuerpo = porGrupo();
  else if (mod.bloques?.length > 1) {
    cuerpo = el("div", { className: "partes partes--anchas" }, mod.bloques.map((b, i) =>
      parte(b.nombre, activos(mod.items).filter((it) => it.n >= b.desde && it.n <= b.hasta), { alcance: "bloque", bloqueLista: String(i + 1) })));
  } else cuerpo = el("div", { className: "pads" }, activos(mod.items).map((it) => unPad(it)));

  // Cuánto lugar necesita: los que tienen nombres o figuras ocupan más
  const conNombres = !mod.grupos && mod.items.some((it) => it.nombre) ? mod.items.length : 0;
  const ancho = mod.grupos || conNombres > 20 || cuerpo.querySelector(".figura") ? "modulo--ancho" : conNombres > 8 ? "modulo--doble" : "";
  return el("article", { className: `tarjeta modulo ${ancho}` },
    el("div", { className: "modulo__cabeza" },
      mod.num && el("span", { className: "modulo__etapa" }, mod.num),
      el("h3", null, mod.nombre),
      botonTodo(completo, mod.nombre, () => marcar({ alcance: "modulo", estado: completo ? "nada" : "bien" }, completo ? `Borraste todo ${mod.nombre}` : ""))),
    cuerpo,
    el("div", { className: "modulo__pie" },
      el("a", { className: "modulo__ver", href: urlMetodoParaRef((mod.grupos ? grupoAbierto() : mod).items.find((it) => !it.baja).ref), target: "_blank", rel: "noopener" }, "Ver en el Método"),
      visto && boton("modulo__ver", "Aclaraciones", () => {
        conAclaraciones = conAclaraciones === mod.id ? null : mod.id;
        app.pintar();
      }, { "aria-expanded": String(conAclaraciones === mod.id) })),
    visto && conAclaraciones === mod.id && aclaraciones(app, a, mod, visto, marcar));
}

const botonTodo = (activo, nombre, alTocar) => boton("boton-todo", "Todo", alTocar, { "aria-pressed": String(activo), "aria-label": `Todo ${nombre}`, "data-foco": `todo-${nombre}` });

function aclaraciones(app, a, mod, visto, marcar) {
  const campo = (nombre, valor, foco, alCambiar) => el("label", null, nombre, el("input", {
    type: "text", className: "campo", value: valor, "data-foco": foco, autocomplete: "off", onChange: (ev) => alCambiar(ev.target.value.trim())
  }));
  return el("div", { className: "aclaraciones" },
    campo("De todo el bloque", a.aclaraciones[mod.id] || visto.nota, `aclaracion-${mod.id}`, (v) => app.cambiar((estado) => {
      const alumno = app.alumno(a.id);
      const marca = estado.marcas.find((m) => m.key === `${a.id}::modulo-${mod.id}`);
      return [
        { store: "alumnos", op: "put", value: { ...alumno, aclaraciones: { ...alumno.aclaraciones, [mod.id]: v } } },
        ...(marca?.nota ? [{ store: "marcas", op: "put", value: { ...marca, nota: "" } }] : [])
      ];
    }, "Guardado")),
    visto.vistos.map((v) => campo(`${v.grupo ? `${mod.unidadGrupo[0].toUpperCase()}${mod.unidadGrupo.slice(1)} ${v.grupo}, ` : ""}${v.n}${v.nombre ? `. ${v.nombre}` : ""}`,
      v.nota, `nota-${v.ref}`, (nota) => marcar({ alcance: "ritmos", grupo: v.grupo, numeros: [v.n], estado: v.estado, nota }, "Guardado"))));
}

function fueraDelMetodo(app, a, bloque, marcas) {
  const extras = [...marcas.values()].filter((m) => m.ref.startsWith("extra-") && m.bloque === bloque);
  const cambiar = (x, cambio) => app.cambiar((estado) => [{ store: "marcas", op: "put", value: { ...estado.marcas.find((m) => m.key === x.key), ...cambio } }], "Guardado");
  return el("section", { className: "categoria" },
    el("h2", null, "Fuera del Método"),
    el("div", { className: "tablero" }, el("article", { className: "tarjeta modulo modulo--ancho" },
      extras.map((x) => el("div", { className: "extra" },
        boton(`pad pad--${x.estado}`, el("b", null, "✓"), () => cambiar(x, { estado: x.estado === "bien" ? "proceso" : "bien" }), { title: NOMBRE_ESTADO[x.estado], "aria-label": `${x.titulo}, ${NOMBRE_ESTADO[x.estado]}` }),
        el("input", { type: "text", className: "campo", value: x.titulo, "aria-label": "Nombre", "data-foco": `${x.ref}-titulo`, onChange: (ev) => ev.target.value.trim() && cambiar(x, { titulo: ev.target.value.trim() }) }),
        el("input", { type: "text", className: "campo", value: x.nota, placeholder: "Aclaración", "aria-label": "Aclaración", "data-foco": `${x.ref}-nota`, onChange: (ev) => cambiar(x, { nota: ev.target.value.trim() }) }),
        boton("boton boton--peligro", "Quitar", () => app.cambiar(() => [{ store: "marcas", op: "delete", key: x.key }], `Quitaste ${x.titulo}`)))),
      el("form", {
        className: "extra",
        onSubmit: (ev) => {
          ev.preventDefault();
          const entrada = ev.target.elements[0];
          const titulo = entrada.value.trim();
          if (!titulo) return;
          entrada.value = "";
          app.cambiar(() => [{ store: "marcas", op: "put", value: crearExtra(a.id, titulo, bloque) }], `Sumaste ${titulo}`);
        }
      },
        el("input", { type: "text", className: "campo", placeholder: "Algo que inventaron o que no está en el Método", "aria-label": "Algo que no está en el Método", "data-foco": "nuevo-extra", autocomplete: "off" }),
        el("button", { type: "submit", className: "boton boton--fuerte" }, "Sumar")))));
}
