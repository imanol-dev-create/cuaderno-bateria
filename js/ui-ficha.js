// La ficha de un alumno (columnas) y cada bloque en grande. Acá se mira; se marca en ui-marcar.js.

import { BLOQUES, datosQueFaltan, deLaUltimaALaPrimera, detalleCancion, marcasDeAlumno, NIVELES, nombrarLoQueFalta, textoBateria, textoEdad } from "./ficha.js";
import { figuraDe } from "./figura.js";
import { bloqueDeModulo, enTramos, itemsByRef, modulosById, urlMetodoParaRef, vistoDelModulo } from "./metodo-helper.js";
import { avisoRetirados, logo } from "./ui-alumnos.js";
import { repertorioGrande } from "./ui-canciones.js";
import { boton, el, enumerar, formatearFecha, nombreDiaPorId, partirFecha } from "./utils.js";

/** Todo lo que hay para mostrar en un bloque del Método: módulos vistos y ejercicios propios. */
function contenidoDelMetodo(app, alumno, bloque) {
  const marcas = marcasDeAlumno(app.estado.marcas, alumno.id);
  const modulos = [...modulosById.values()]
    .filter((m) => bloqueDeModulo(m) === bloque)
    .map((m) => vistoDelModulo(m, marcas))
    .filter(Boolean)
    .map((v) => ({ ...v, nota: alumno.aclaraciones[v.mod.id] || v.nota }));
  const extras = [...marcas.values()].filter((m) => m.ref.startsWith("extra-") && m.bloque === bloque);
  return { modulos, extras, vacio: modulos.length + extras.length === 0 };
}

// ---------- Ficha ----------

export function vistaFicha(app) {
  const a = app.alumno();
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
      el("div", { className: "ficha__derecha" }, el("div", { className: "ficha__datos" },
        el("a", { className: "boton boton--fuerte", href: `#/${a.id}/marcar` }, "Marcar lo que sabe"),
        el("a", { className: "boton boton-bloque bloque--repertorio", href: `#/${a.id}/repertorio` }, "Canciones"),
        el("a", { className: "boton", href: `#/${a.id}/datos` }, "Datos",
          faltan > 0 && el("span", { className: "pastilla" }, `${faltan === 1 ? "falta" : "faltan"}: ${nombrarLoQueFalta(a)}`))),
        el("div", { className: "ficha__datos" }, chipsDeDatos(a).map((t) => el("span", { className: "chip" }, t))))),
    avisoRetirados(app, [a], true),
    columnas.length > 0 ? el("div", { className: "columnas" }, columnas) : fichaVacia(a));
}

function barraDelDia(app, a) {
  const compas = app.delDia(a.dia);
  return el("nav", { className: "barra-dia", "aria-label": "Alumnos" },
    el("a", { href: "#/", "aria-label": "Todos los alumnos" }, logo("barra-dia__logo")),
    el("a", { className: "boton", href: "#/" }, "Todos los alumnos"),
    el("strong", null, a.archivado ? "Archivado" : nombreDiaPorId(a.dia)),
    !a.archivado && el("div", { className: `barra-dia__alumnos ${compas.length > 8 ? "barra-dia__alumnos--muchos" : ""}` }, compas.map((x) =>
      el("a", { className: "boton", href: `#/${x.id}`, "aria-current": x.id === a.id ? "page" : null }, x.nombre))),
    boton("boton barra-dia__preguntar", "Preguntar", () => app.abrirPreguntas()));
}

function chipsDeDatos(a) {
  const { primeraClase, otrosInstrumentos } = a.datos;
  const chips = [textoEdad(a.datos)].filter(Boolean);
  const arranco = partirFecha(primeraClase);
  if (arranco) chips.push(`Arrancó ${arranco.dia ? "el" : "en"} ${formatearFecha(primeraClase, true)}`);
  if (a.datos.bateria) chips.push(textoBateria(a.datos));
  if (otrosInstrumentos && otrosInstrumentos !== "Ninguno") chips.push(`También toca: ${otrosInstrumentos}`);
  if (a.pedidos.length > 0) chips.push(`Pidió ${a.pedidos.length === 1 ? "1 canción" : `${a.pedidos.length} canciones`}`);
  return chips;
}

function fichaVacia(a) {
  const paso = (href, className, titulo, texto) => el("a", { className: `paso ${className}`, href }, el("h2", null, titulo), el("p", null, texto));
  return el("section", { className: "ficha-vacia" },
    paso(`#/${a.id}/marcar`, "bloque--ritmos", "Marcar lo que sabe", "Todo el Método para tildar con clics"),
    paso(`#/${a.id}/repertorio`, "bloque--repertorio", "Canciones", "De a una, o muchas juntas escritas o dictadas"),
    paso(`#/${a.id}/datos`, "bloque--datos", "Datos", "Las preguntas para hacerle, en amarillo"));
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
  return panel(a, "repertorio", a.repertorio.length, deLaUltimaALaPrimera(a.repertorio).map(({ cancion: c, numero }) => {
    const detalle = detalleCancion(c);
    return el("article", { className: "tarjeta cancion" },
      el("span", { className: "cancion__numero" }, numero),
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

function cabezaModulo(mod, insignia) {
  return el("div", { className: "modulo__cabeza" },
    mod.num && el("span", { className: "modulo__etapa", title: `Etapa ${mod.num}` }, mod.num),
    el("h3", null, mod.nombre),
    insignia && el("span", { className: "insignia" }, insignia));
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

/** Los números de un módulo o de una frase: con su nombre al lado (y en grande, su figura), o sueltos y con las aclaraciones abajo. */
function numeros(vistos, conNombres, entero) {
  if (conNombres && vistos.some((v) => v.nombre || (entero && figuraDe(v.ref)))) {
    const figura = (v) => entero && figuraDe(v.ref);
    const detalle = (v) => (!figura(v) && itemsByRef.get(v.ref).detalle) || ""; // Son las manos, que en el dibujo ya están
    return juntarIguales(vistos, (v) => [v.nombre, detalle(v), aclaracion(v), figura(v) && v.ref].join("|")).map((g) =>
      el("div", { className: "fila" },
        el("span", { className: "pads" }, g.map(pad)),
        el("span", { className: "fila__texto" }, [g[0].nombre, detalle(g[0])].filter(Boolean).join(" · "), " ", el("small", null, aclaracion(g[0])), figura(g[0]))));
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

function tarjetaModulo(v, { conNombres, entero = false }) {
  const insignia = v.grupos && !v.completo ? "" : insigniaDe(v);
  const ostinatos = v.mod.unidadGrupo === "ostinato"; // Son 78 ritmos en cada uno: si están todos, no se dibujan ni en grande
  // Con la insignia alcanza: abajo solo quedan los números que tienen algo para decir
  const mostrar = (x, tieneInsignia) => (tieneInsignia && (!entero || ostinatos) ? x.vistos.filter(aclaracion) : x.vistos);
  let cuerpo;
  if (v.grupos && !(v.completo && !entero && !v.vistos.some(aclaracion))) {
    // En la ficha, si hay varias frases enteras van juntas en una fila: ahí cada número es una frase. Las figuras y los ostinatos no van numerados
    const figuras = v.mod.unidadGrupo === "figura";
    let enteras = entero || figuras || ostinatos ? [] : v.grupos.filter((g) => g.completo && !g.nota && !g.vistos.some(aclaracion));
    if (enteras.length < 3) enteras = [];
    const resto = v.grupos.filter((g) => !enteras.includes(g));
    cuerpo = [
      enteras.length > 0 && el("div", { className: "frase" },
        el("strong", null, { frase: "Frases enteras", módulo: "Módulos enteros" }[v.mod.unidadGrupo] || "Bloques enteros"),
        el("div", { className: "pads" }, enteras.map((g) => pad({ ...g.vistos[0], n: g.grupo.n, nombre: g.grupo.nombre })))),
      ...resto.map((g) => {
        const suya = insigniaDe(g);
        const lista = mostrar(g, suya);
        return el("div", { className: `frase ${figuras && !entero ? "frase--figura" : ""}` },
          figuras && !entero && figuraDe(g.grupo.items[0].ref, { manos: false }),
          el("strong", null, v.mod.unidadGrupo === "módulo" ? `${g.grupo.n}. ${g.grupo.nombre}` : g.grupo.nombre), suya && el("span", { className: "insignia" }, suya), g.nota && el("small", null, `(${g.nota})`),
          lista.length > 0 && numeros(ostinatos && !entero ? enTramos(lista) : lista, conNombres && (entero || !figuras), entero));
      })
    ];
  } else {
    const lista = v.grupos ? [] : mostrar(v, insignia);
    cuerpo = lista.length > 0 && numeros(lista, conNombres, entero);
  }
  return el("article", { className: "tarjeta modulo" },
    cabezaModulo(v.mod, insignia), cuerpo, v.nota && el("p", { className: "modulo__nota" }, `(${v.nota})`));
}

function tarjetaExtra(marca) {
  return el("article", { className: "tarjeta modulo" },
    el("div", { className: "modulo__cabeza" }, el("h3", null, marca.titulo || "Sin nombre"),
      marca.link && el("a", { className: "boton boton--chico", href: marca.link, target: "_blank", rel: "noopener", "aria-label": `Abrir ${marca.titulo} en el Método` }, "Abrir")),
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

function metodoGrande(app, a, bloque) {
  const { modulos, extras } = contenidoDelMetodo(app, a, bloque);
  return el("div", { className: "modulos" },
    modulos.map((v) => tarjetaModulo(v, { conNombres: true, entero: true })),
    extras.map((x) => tarjetaExtra(x)),
    el("a", { className: "marcar-mas", href: `#/${a.id}/marcar/${bloque}` }, "Marcar lo que sabe"));
}
