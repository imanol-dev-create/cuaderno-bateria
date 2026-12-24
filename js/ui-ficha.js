// La ficha de un alumno (columnas) y cada bloque en grande, donde también se puede corregir a mano.

import { BLOQUES, datosQueFaltan, detalleCancion, identificarCancion, marcasDeAlumno, NIVELES, nombrarLoQueFalta, textoEdad } from "./ficha.js";
import { bloqueDeModulo, modulosById, obtenerEstadoEfectivo, urlMetodoParaRef, vistoDelModulo } from "./metodo-helper.js";
import { logo } from "./ui-alumnos.js";
import { boton, el, enumerar, formatearFecha, nombreDiaPorId, normalizarFecha } from "./utils.js";

const EJEMPLOS = [
  "El repertorio en orden: Seven Nation Army, Flaca y De música ligera, que ya le sale bien",
  "Hizo las etapas 1, 2 y 3 completas, y de shuffle los 5 primeros",
  "Break número 8, semicorcheas constantes",
  "Arrancó en marzo de 2024, tiene batería y pidió Enter Sandman"
];

// Qué se está editando en la vista grande: { alumnoId, id } de una canción o un módulo
let editando = null;
let sumandoModulo = false;

const esMayuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/** Todo lo que hay para mostrar en un bloque del Método: módulos vistos y ejercicios propios. */
function contenidoDelMetodo(app, alumno, bloque) {
  const marcas = marcasDeAlumno(app.estado.marcas, alumno.id);
  const modulos = [...modulosById.values()]
    .filter((m) => bloqueDeModulo(m) === bloque)
    .map((m) => vistoDelModulo(m, marcas))
    .filter(Boolean)
    .map((v) => ({ ...v, nota: alumno.aclaraciones[v.mod.id] || v.nota }));
  const extras = [...marcas.values()].filter((m) => m.ref.startsWith("extra-") && m.bloque === bloque);
  return { marcas, modulos, extras, vacio: modulos.length + extras.length === 0 };
}

// ---------- Ficha ----------

export function vistaFicha(app) {
  const a = app.alumno();
  editando = null;
  sumandoModulo = false;
  const faltan = datosQueFaltan(a).length;
  const paneles = BLOQUES.map(({ id }) => (id === "repertorio" ? panelRepertorio(a) : panelMetodo(app, a, id)));
  const [repertorio, ritmos, breaks, estilos, tecnica] = paneles;
  const apilados = [breaks, estilos].filter(Boolean);
  const columnas = [
    repertorio,
    ritmos,
    apilados.length === 2 ? el("div", { className: "columna-doble" }, apilados) : apilados[0],
    tecnica
  ].filter(Boolean);

  return el("div", { className: "ficha" },
    barraDelDia(app, a),
    el("header", { className: "ficha__cabeza" },
      el("h1", { className: a.nombre.length > 14 ? "nombre-largo" : "" }, a.nombre),
      el("div", { className: "ficha__datos" },
        chipsDeDatos(a).map((t) => el("span", { className: "chip" }, t)),
        el("a", { className: "boton", href: `#/${a.id}/datos` }, "Datos",
          faltan > 0 && el("span", { className: "pastilla" }, `${faltan === 1 ? "falta" : "faltan"}: ${nombrarLoQueFalta(a)}`)))),
    columnas.length > 0 ? el("div", { className: "columnas" }, columnas) : fichaVacia(a));
}

function barraDelDia(app, a) {
  const compas = app.delDia(a.dia);
  return el("nav", { className: "barra-dia", "aria-label": "Alumnos" },
    el("a", { href: "#/", "aria-label": "Todos los alumnos" }, logo("barra-dia__logo")),
    el("a", { className: "boton boton--fuerte", href: "#/" }, "Todos los alumnos"),
    el("strong", null, a.archivado ? "Archivado" : nombreDiaPorId(a.dia)),
    !a.archivado && el("div", { className: "barra-dia__alumnos" }, compas.map((x) =>
      el("a", { className: `boton ${x.id === a.id ? "boton--listo" : ""}`, href: `#/${x.id}`, "aria-current": x.id === a.id ? "page" : null }, x.nombre))));
}

function chipsDeDatos(a) {
  const { primeraClase, bateria, bateriaDetalle, otrosInstrumentos } = a.datos;
  const chips = [textoEdad(a.datos)].filter(Boolean);
  if (/^\d{4}/.test(primeraClase)) chips.push(`Arrancó en ${formatearFecha(primeraClase, true)}`);
  else if (primeraClase) chips.push(`Arrancó: ${primeraClase}`);
  if (bateria) chips.push(`${bateria === "si" ? "Tiene batería" : "No tiene batería"}${bateriaDetalle ? ` (${bateriaDetalle})` : ""}`);
  if (otrosInstrumentos && otrosInstrumentos !== "Ninguno") chips.push(`También toca: ${otrosInstrumentos}`);
  if (a.pedidos.length > 0) chips.push(`Pidió ${a.pedidos.length === 1 ? "1 canción" : `${a.pedidos.length} canciones`}`);
  return chips;
}

function fichaVacia(a) {
  return el("section", { className: "ficha-vacia" },
    el("h2", null, `Contame qué sabe hacer ${a.nombre}`),
    el("p", null, "Tocá Dictar y decilo como te salga, todo junto o de a partes. Por ejemplo:"),
    el("ul", null, EJEMPLOS.map((t) => el("li", null, `«${t}»`))),
    el("p", null, "O cargalo a mano:"),
    el("div", { className: "ficha-vacia__bloques" }, BLOQUES.map((b) => el("a", { className: `boton boton-bloque bloque--${b.id}`, href: `#/${a.id}/${b.id}` }, b.nombre))));
}

function panel(a, bloque, cuantos, ...contenido) {
  const { nombre } = BLOQUES.find((b) => b.id === bloque);
  return el("section", { className: `bloque bloque--${bloque} panel` },
    el("a", { className: "panel__titulo", href: `#/${a.id}/${bloque}`, title: `Ver ${nombre.toLowerCase()} en grande` },
      el("h2", null, nombre), cuantos > 0 && el("span", null, cuantos), iconoAgrandar()),
    el("div", { className: "panel__lista", "data-scroll": bloque, tabindex: "-1" }, ...contenido));
}

function panelRepertorio(a) {
  if (a.repertorio.length === 0) return null;
  return panel(a, "repertorio", a.repertorio.length, a.repertorio.map((c, i) => {
    const detalle = detalleCancion(c);
    return el("article", { className: "tarjeta cancion" },
      el("span", { className: "cancion__numero" }, i + 1),
      el("strong", null, c.titulo),
      c.nivel > 0 && el("span", { className: "barritas", role: "img", "aria-label": NIVELES[c.nivel], title: NIVELES[c.nivel] }, barritas(c.nivel)),
      detalle && el("span", { className: "cancion__detalle" }, detalle));
  }));
}

function barritas(nivel) {
  return [1, 2, 3, 4].map((n) => el("i", { className: n <= nivel ? "llena" : "" }));
}

function panelMetodo(app, a, bloque) {
  const { modulos, extras, vacio } = contenidoDelMetodo(app, a, bloque);
  if (vacio) return null;
  return panel(a, bloque, 0, modulos.map((v) => tarjetaModulo(v, { conNombres: bloque !== "ritmos" })), extras.map((x) => tarjetaExtra(x)));
}

function iconoAgrandar() {
  const svg = document.getElementById("icono-agrandar").content.firstElementChild.cloneNode(true);
  return svg;
}

// ---------- Tarjeta de un módulo del Método ----------

function cabezaModulo(mod, insignia, ...acciones) {
  return el("div", { className: "modulo__cabeza" },
    mod.num && el("span", { className: "modulo__etapa", title: `Etapa ${mod.num}` }, mod.num),
    el("h3", null, mod.nombre),
    insignia && el("span", { className: "insignia" }, insignia),
    ...acciones);
}

function pad(v) {
  return el("a", {
    className: `pad ${v.estado === "proceso" ? "pad--proceso" : ""}`, href: urlMetodoParaRef(v.ref), target: "_blank", rel: "noopener",
    title: `Ver en el Método: ${v.nombre || `número ${v.n}`}${v.estado === "proceso" ? " (todavía no sale)" : ""}`
  }, v.n);
}

/** Junta números seguidos que dicen lo mismo, para no repetir el texto. */
function juntarIguales(vistos, clave) {
  const grupos = [];
  for (const v of vistos) {
    const previo = grupos.at(-1);
    if (previo && clave(previo[0]) === clave(v)) previo.push(v);
    else grupos.push([v]);
  }
  return grupos;
}

function aclaracion(v) {
  const partes = [v.estado === "proceso" && "todavía no sale", v.nota].filter(Boolean);
  return partes.length > 0 ? `(${partes.join(", ")})` : "";
}

/** Los números de un módulo o de una frase: con su nombre al lado, o sueltos y con las aclaraciones abajo. */
function numeros(vistos, conNombres, mod) {
  if (conNombres && vistos.some((v) => v.nombre)) {
    const detalle = (v) => mod.items.find((it) => it.ref === v.ref)?.detalle || "";
    return juntarIguales(vistos, (v) => [v.nombre, detalle(v), aclaracion(v)].join("|")).map((g) =>
      el("div", { className: "fila" },
        el("span", { className: "pads" }, g.map(pad)),
        el("span", { className: "fila__texto" }, [g[0].nombre, detalle(g[0])].filter(Boolean).join(" · "), " ", el("small", null, aclaracion(g[0])))));
  }
  const conAclaracion = juntarIguales(vistos.filter(aclaracion), aclaracion);
  return [
    el("div", { className: "pads" }, vistos.map(pad)),
    ...conAclaracion.map((g) => el("p", { className: "modulo__nota" }, `${enumerar(g.map((v) => v.n))} ${aclaracion(g[0])}`))
  ];
}

/** "Todo", "Todo menos 9" o nada si vio solo una parte. */
function insigniaDe(v) {
  if (v.completo) return "Todo";
  const casi = v.faltan.length <= 3 && v.vistos.length >= v.faltan.length * 4;
  return casi ? `Todo menos ${enumerar(v.faltan)}` : "";
}

function tarjetaModulo(v, { conNombres, entero = false, acciones = [] }) {
  const insignia = v.grupos && !v.completo ? "" : insigniaDe(v);
  // Con la insignia alcanza: abajo solo quedan los números que tienen algo para decir
  const mostrar = (x, tieneInsignia) => (tieneInsignia && !entero ? x.vistos.filter(aclaracion) : x.vistos);
  let cuerpo;
  if (v.grupos && !(v.completo && !entero && !v.vistos.some(aclaracion))) {
    // En la ficha, si hay varias frases enteras van juntas en una fila: ahí cada número es una frase
    let enteras = entero ? [] : v.grupos.filter((g) => g.completo && !g.nota && !g.vistos.some(aclaracion));
    if (enteras.length < 3) enteras = [];
    const resto = v.grupos.filter((g) => !enteras.includes(g));
    cuerpo = [
      enteras.length > 0 && el("div", { className: "frase" },
        el("strong", null, v.mod.unidadGrupo === "frase" ? "Frases enteras" : "Bloques enteros"),
        el("div", { className: "pads" }, enteras.map((g) => pad({ ...g.vistos[0], n: g.grupo.n, nombre: g.grupo.nombre })))),
      ...resto.map((g) => {
        const suya = insigniaDe(g);
        const lista = mostrar(g, suya);
        return el("div", { className: "frase" },
          el("strong", null, g.grupo.nombre), suya && el("span", { className: "insignia" }, suya), g.nota && el("small", null, `(${g.nota})`),
          lista.length > 0 && numeros(lista, conNombres, v.mod));
      })
    ];
  } else {
    const lista = v.grupos ? [] : mostrar(v, insignia);
    cuerpo = lista.length > 0 && numeros(lista, conNombres, v.mod);
  }
  return el("article", { className: "tarjeta modulo" },
    cabezaModulo(v.mod, insignia, ...acciones), cuerpo, v.nota && el("p", { className: "modulo__nota" }, `(${v.nota})`));
}

function tarjetaExtra(marca, ...acciones) {
  return el("article", { className: "tarjeta modulo" },
    el("div", { className: "modulo__cabeza" }, el("h3", null, marca.titulo || "Sin nombre"), ...acciones),
    aclaracion(marca) && el("p", { className: "modulo__nota" }, aclaracion(marca)));
}

// ---------- Un bloque en grande ----------

export function cabezaGrande(app, a, titulo, ...extra) {
  return el("header", { className: "grande__cabeza" },
    el("div", null, el("p", null, a.nombre), el("h1", null, titulo)),
    ...extra,
    el("a", { className: "boton boton--fuerte", href: `#/${a.id}` }, "Volver a la ficha"));
}

export function vistaBloque(app) {
  const a = app.alumno();
  const bloque = BLOQUES.find((b) => b.id === app.ruta.bloque) || BLOQUES[0];
  const pestanas = el("nav", { className: "pestanas", "aria-label": "Bloques" }, BLOQUES.map((b) =>
    el("a", { className: `boton boton-bloque bloque--${b.id}`, href: `#/${a.id}/${b.id}`, "aria-current": b === bloque ? "page" : null }, b.nombre)));
  return el("div", { className: "grande" },
    cabezaGrande(app, a, bloque.nombre, pestanas),
    bloque.id === "repertorio" ? repertorioGrande(app, a) : metodoGrande(app, a, bloque.id));
}

const seEdita = (a, id) => editando?.alumnoId === a.id && editando.id === id;

function alternarEdicion(app, a, id) {
  editando = seEdita(a, id) ? null : { alumnoId: a.id, id };
  sumandoModulo = false;
  app.pintar();
}

function repertorioGrande(app, a) {
  return el("div", { className: "canciones" },
    a.repertorio.map((c, i) => (seEdita(a, c.id) ? editarCancion(app, a, c, i) : cancionGrande(app, a, c, i))),
    el("form", {
      className: "sumar",
      onSubmit: async (ev) => {
        ev.preventDefault();
        const titulo = ev.target.elements[0].value.trim();
        if (!titulo) return;
        ev.target.elements[0].value = "";
        await app.anotar(a.id, [{ tipo: "cancion", titulo }], `Sumaste ${titulo}`);
      }
    },
      el("input", { type: "text", className: "campo", placeholder: "Sumar una canción", "aria-label": "Sumar una canción", "data-foco": "nueva-cancion", autocomplete: "off" }),
      el("button", { type: "submit", className: "boton boton--fuerte" }, "Sumar")));
}

function cancionGrande(app, a, c, i) {
  const ponerNivel = (n) => app.editarAlumno(a.id, (x) => {
    const cancion = x.repertorio.find((y) => y.id === c.id);
    cancion.nivel = cancion.nivel === n ? 0 : n;
  });
  return el("article", { className: "tarjeta-grande cancion-grande" },
    el("span", { className: "cancion-grande__numero" }, i + 1),
    el("div", { className: "cancion-grande__cuerpo" },
      el("div", { className: "cancion-grande__titulo" },
        el("h2", null, c.titulo),
        el("span", null, [c.artista, formatearFecha(c.fecha, true)].filter(Boolean).join(" · "))),
      el("div", { className: "nivel" },
        [1, 2, 3, 4].map((n) => boton(`nivel__barra ${n <= c.nivel ? "llena" : ""}`, "", () => ponerNivel(n), { "aria-label": NIVELES[n], title: NIVELES[n], "aria-pressed": String(n === c.nivel), "data-foco": `${c.id}-${n}` })),
        el("strong", null, NIVELES[c.nivel] || "¿Cómo le sale?")),
      c.nota && el("p", null, esMayuscula(c.nota))),
    boton("boton boton--chico", "Editar", () => alternarEdicion(app, a, c.id)));
}

function editarCancion(app, a, c, i) {
  const guardar = (campo, valor) => app.editarAlumno(a.id, (x) => (x.repertorio.find((y) => y.id === c.id)[campo] = valor), "Guardado");
  const campo = (id, nombre, valor, alCambiar, placeholder = "") => el("label", null, nombre, el("input", {
    type: "text", className: "campo", value: valor, placeholder, "data-foco": `${c.id}-${id}`, onChange: (ev) => alCambiar(ev.target.value.trim())
  }));
  const mover = (pasos) => app.editarAlumno(a.id, (x) => {
    const [cancion] = x.repertorio.splice(i, 1);
    x.repertorio.splice(i + pasos, 0, cancion);
  });
  return el("article", { className: "tarjeta-grande editor" },
    campo("titulo", "Canción", c.titulo, (v) => {
      if (!v) return app.avisar("La canción necesita un nombre.");
      const { titulo, artista } = identificarCancion(v, "", app.estado.alumnos);
      return app.editarAlumno(a.id, (x) => Object.assign(x.repertorio.find((y) => y.id === c.id), { titulo, artista }), "Guardado");
    }),
    campo("artista", "Artista", c.artista, (v) => guardar("artista", v)),
    campo("fecha", "Cuándo la vieron", formatearFecha(c.fecha, true), (v) => guardar("fecha", normalizarFecha(v)), "marzo 2024"),
    campo("nota", "Aclaración", c.nota, (v) => guardar("nota", v), "le cuesta el final"),
    el("div", { className: "editor__botones" },
      boton("boton boton--fuerte", "Listo", () => alternarEdicion(app, a, c.id)),
      boton("boton", "Va antes", () => mover(-1), { disabled: i === 0 }),
      boton("boton", "Va después", () => mover(1), { disabled: i === a.repertorio.length - 1 }),
      boton("boton boton--peligro", "Quitar", () => app.editarAlumno(a.id, (x) => (x.repertorio = x.repertorio.filter((y) => y.id !== c.id)), `Quitaste ${c.titulo}`))));
}

function metodoGrande(app, a, bloque) {
  const { marcas, modulos, extras } = contenidoDelMetodo(app, a, bloque);
  const vistos = new Set(modulos.map((v) => v.mod.id));
  const editar = (id) => boton("boton boton--chico", "Editar", () => alternarEdicion(app, a, id));
  const delBloque = [...modulosById.values()].filter((m) => bloqueDeModulo(m) === bloque);
  const visibles = delBloque.filter((m) => vistos.has(m.id) || seEdita(a, m.id));
  const faltan = delBloque.filter((m) => !visibles.includes(m));

  return el("div", { className: "modulos" },
    visibles.map((m) => (seEdita(a, m.id)
      ? editarModulo(app, a, m, marcas)
      : tarjetaModulo(modulos.find((v) => v.mod === m), { conNombres: true, entero: true, acciones: [editar(m.id)] }))),
    extras.map((x) => (seEdita(a, x.ref) ? editarExtra(app, a, x) : tarjetaExtra(x, editar(x.ref)))),
    el("section", { className: "sumar sumar--modulo" },
      sumandoModulo
        ? [
            faltan.map((m) => boton("boton", m.num ? `${m.num}. ${m.nombre}` : m.nombre, () => alternarEdicion(app, a, m.id))),
            sumarExtra(app, a, bloque)
          ]
        : boton("sumar__boton", "Sumar algo más", () => {
            sumandoModulo = true;
            app.pintar();
          })));
}

function sumarExtra(app, a, bloque) {
  return el("form", {
    className: "sumar__extra",
    onSubmit: (ev) => {
      ev.preventDefault();
      const titulo = ev.target.elements[0].value.trim();
      if (!titulo) return;
      ev.target.elements[0].value = "";
      sumandoModulo = false;
      app.anotar(a.id, [{ tipo: "extra", titulo, bloque }], `Sumaste ${titulo}`);
    }
  },
    el("input", { type: "text", className: "campo", placeholder: "Algo que no está en el Método", "aria-label": "Algo que no está en el Método", "data-foco": "nuevo-extra", autocomplete: "off" }),
    el("button", { type: "submit", className: "boton boton--fuerte" }, "Sumar"));
}

const SIGUIENTE = { nada: "bien", bien: "proceso", proceso: "nada" };
const NOMBRE_ESTADO = { nada: "sin ver", bien: "visto", proceso: "todavía no sale" };

function editarModulo(app, a, mod, marcas) {
  const marcar = (accion, mensaje) => app.anotar(a.id, [{ tipo: "metodo", modulo: mod.id, ...accion }], mensaje);
  const deUnGrupo = (items, grupo) => {
    const leer = (it) => ({ it, ...obtenerEstadoEfectivo(it.ref, marcas) });
    const leidos = items.filter((it) => !it.baja).map(leer);
    const conNota = leidos.filter((x) => x.estado !== "nada" && x.nota && !x.heredado);
    return [
      el("div", { className: "pads" }, leidos.map(({ it, estado, nota, heredado }) => boton(
        `pad pad--${estado}`, it.n,
        () => marcar({ grupo, numeros: [it.n], estado: SIGUIENTE[estado], nota: heredado ? "" : nota }),
        { "data-foco": it.ref, title: `${it.nombre || `Número ${it.n}`}: ${NOMBRE_ESTADO[estado]}`, "aria-label": `${it.n}, ${it.nombre || ""} ${NOMBRE_ESTADO[estado]}` }))),
      conNota.map(({ it, estado, nota }) => el("label", { className: "editor__nota" }, `Aclaración del ${it.n}`, el("input", {
        type: "text", className: "campo", value: nota, "data-foco": `nota-${it.ref}`,
        onChange: (ev) => marcar({ grupo, numeros: [it.n], estado, nota: ev.target.value.trim() }, "Guardado")
      })))
    ];
  };
  const borrarTodo = () => app.cambiar((estado) => {
    const alumno = app.alumno(a.id);
    const { [mod.id]: _, ...aclaraciones } = alumno.aclaraciones;
    const refs = new Set([`modulo-${mod.id}`, ...(mod.grupos || []).map((g) => g.ref), ...(mod.items || mod.grupos.flatMap((g) => g.items)).map((it) => it.ref)]);
    return [
      { store: "alumnos", op: "put", value: { ...alumno, aclaraciones } },
      ...estado.marcas.filter((m) => m.alumnoId === a.id && refs.has(m.ref)).map((m) => ({ store: "marcas", op: "delete", key: m.key }))
    ];
  }, `Quitaste ${mod.nombre}`);

  return el("article", { className: "tarjeta modulo editor" },
    cabezaModulo(mod, ""),
    el("p", { className: "editor__ayuda" },
      el("span", { className: "pad pad--bien" }, "1"), "visto",
      el("span", { className: "pad pad--proceso" }, "1"), "todavía no sale",
      el("span", { className: "pad pad--nada" }, "1"), "sin ver"),
    mod.grupos
      ? mod.grupos.map((g) => el("div", { className: "frase" }, el("strong", null, g.nombre), deUnGrupo(g.items, g.n)))
      : deUnGrupo(mod.items),
    el("label", { className: "editor__nota" }, "Aclaración general", el("input", {
      type: "text", className: "campo", placeholder: "recién empezamos", "data-foco": `aclaracion-${mod.id}`,
      value: a.aclaraciones[mod.id] || marcas.get(`modulo-${mod.id}`)?.nota || "",
      onChange: (ev) => guardarAclaracion(app, a, mod, ev.target.value.trim())
    })),
    el("div", { className: "editor__botones" },
      boton("boton boton--fuerte", "Listo", () => alternarEdicion(app, a, mod.id)),
      boton("boton", "Lo vio todo", () => marcar({ alcance: "modulo", estado: "bien" })),
      boton("boton boton--peligro", "Quitar", borrarTodo)));
}

function guardarAclaracion(app, a, mod, texto) {
  return app.cambiar((estado) => {
    const alumno = app.alumno(a.id);
    const marca = estado.marcas.find((m) => m.key === `${a.id}::modulo-${mod.id}`);
    return [
      { store: "alumnos", op: "put", value: { ...alumno, aclaraciones: { ...alumno.aclaraciones, [mod.id]: texto } } },
      ...(marca?.nota ? [{ store: "marcas", op: "put", value: { ...marca, nota: "" } }] : [])
    ];
  }, "Guardado");
}

function editarExtra(app, a, x) {
  const guardar = (cambio) => app.cambiar((estado) => [{ store: "marcas", op: "put", value: { ...estado.marcas.find((m) => m.key === x.key), ...cambio } }], "Guardado");
  return el("article", { className: "tarjeta modulo editor" },
    el("label", null, "Nombre", el("input", { type: "text", className: "campo", value: x.titulo, "data-foco": `${x.ref}-titulo`, onChange: (ev) => ev.target.value.trim() && guardar({ titulo: ev.target.value.trim() }) })),
    el("label", null, "Aclaración", el("input", { type: "text", className: "campo", value: x.nota, "data-foco": `${x.ref}-nota`, onChange: (ev) => guardar({ nota: ev.target.value.trim() }) })),
    el("div", { className: "editor__botones" },
      boton("boton boton--fuerte", "Listo", () => alternarEdicion(app, a, x.ref)),
      boton("boton", x.estado === "proceso" ? "Ya le sale" : "Todavía no sale", () => guardar({ estado: x.estado === "proceso" ? "bien" : "proceso" })),
      boton("boton boton--peligro", "Quitar", () => app.cambiar(() => [{ store: "marcas", op: "delete", key: x.key }], `Quitaste ${x.titulo}`))));
}
