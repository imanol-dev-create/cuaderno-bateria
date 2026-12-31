// La ficha del alumno: qué datos tiene y cómo se modifican (SIN pantalla, se prueba con `node --test`).

import { CATALOGO_SEMILLA } from "../data/catalogo-canciones.js";
import { itemsByRef, leerLinkDelMetodo, obtenerEstadoHeredado, refsInternasDeModulo, resolverAccionMetodo, retiradosDelMetodo } from "./metodo-helper.js";
import {
  ahoraLocalISO,
  anioDeNacimiento,
  clonar,
  DIAS_SEMANA,
  enumerar,
  escribirCumpleanos,
  ESPORADICO,
  formatearFecha,
  generarId,
  hoyLocal,
  leerCumpleanos,
  minutosDe,
  normalizarFecha,
  normalizarTexto,
  partirFecha,
  TODOS_LOS_DIAS
} from "./utils.js";

export const BLOQUES = [
  { id: "repertorio", nombre: "Repertorio" },
  { id: "ritmos", nombre: "Ritmos" },
  { id: "breaks", nombre: "Breaks" },
  { id: "estilos", nombre: "Estilos" },
  { id: "tecnica", nombre: "Técnica" }
];

// Cómo sale una canción. 0 = sin definir
export const NIVELES = ["", "Recién empieza", "Hay que reforzar", "Sale bien", "Sale muy bien"];

// Lo que hay que saber de cada alumno. Mientras falta, aparece en amarillo con la pregunta para hacerle.
export const DATOS = [
  { id: "primeraClase", nombre: "Primera clase", pregunta: "¿Cuándo arrancó?" },
  { id: "cumpleanos", nombre: "Cumpleaños", pregunta: "¿Cuándo cumplís?" },
  { id: "edad", nombre: "Edad", pregunta: "¿Cuántos años tenés?" },
  { id: "duracion", nombre: "Duración", pregunta: "¿Cuánto dura?" },
  { id: "bateria", nombre: "Batería en casa", corto: "batería", pregunta: "¿Tenés batería?" },
  { id: "nivelInicial", nombre: "Con qué nivel llegó", corto: "nivel con que llegó", pregunta: "¿Ya tocabas antes?" },
  { id: "otrosInstrumentos", nombre: "Otros instrumentos", pregunta: "¿Tocás algún otro?" }
];

// Los datos que se eligen con botones
export const OPCIONES = {
  duracion: ["Media hora", "1 hora"],
  nivelInicial: ["De cero", "Principiante", "Intermedio", "Avanzado"]
};

/** Pasa un texto ("30 min", "desde cero") a una de las opciones. Vacío si no es ninguna. */
export function elegirOpcion(id, texto) {
  const t = normalizarTexto(texto || "");
  if (id === "duracion") return { 30: "Media hora", 60: "1 hora" }[minutosDe(texto)] || "";
  const pistas = [/\bcero\b|\bnunca\b|\bnada\b/, /princip|basic/, /intermedi/, /avanzad/];
  return OPCIONES.nivelInicial[pistas.findIndex((pista) => pista.test(t))] || "";
}

// ---------- Datos de un alumno ----------

/** Completa lo que falte, así un alumno viejo o cargado a medias nunca rompe la pantalla. */
export function completarAlumno(a) {
  const cumple = leerCumpleanos(a.datos?.cumpleanos);
  const alumno = {
    ...a,
    dia: TODOS_LOS_DIAS.some((d) => d.id === a.dia) ? a.dia : ESPORADICO,
    orden: Number(a.orden) || 0,
    archivado: Boolean(a.archivado),
    datos: {
      ...Object.fromEntries(DATOS.map((d) => [d.id, ""])),
      bateriaTipo: "", // "acústica", "electrónica" o "acústica y electrónica"
      bateriaDetalle: "",
      edadAl: "", // Qué día se anotó la edad, para que siga creciendo aunque no se sepa el cumpleaños
      ...a.datos,
      ...(cumple && { cumpleanos: escribirCumpleanos(cumple) }),
      primeraClase: normalizarFecha(a.datos?.primeraClase, true),
      // Si lo que había escrito no es ninguna opción se conserva, y se vuelve a preguntar
      ...Object.fromEntries(Object.keys(OPCIONES).map((id) => [id, elegirOpcion(id, a.datos?.[id]) || a.datos?.[id] || ""]))
    },
    repertorio: (a.repertorio || []).map((c) => ({ artista: "", fecha: "", nivel: 0, nota: "", ...c })),
    pedidos: (a.pedidos || []).map((p) => ({ artista: "", ...p })),
    notas: a.notas || [],
    aclaraciones: { ...a.aclaraciones } // Una aclaración por módulo: { shuffle: "recién empezamos" }
  };
  // Antes el tipo de batería se anotaba suelto, en el detalle
  if (alumno.datos.bateria === "si" && !alumno.datos.bateriaTipo) ponerBateria(alumno.datos, "si", alumno.datos.bateriaDetalle);
  return alumno;
}

export function crearAlumno(nombre, dia, alumnos) {
  const ahora = ahoraLocalISO();
  const orden = Math.max(-1, ...alumnos.filter((a) => a.dia === dia).map((a) => a.orden)) + 1;
  return completarAlumno({ id: generarId(), nombre, dia, orden, creadoEn: ahora, modificadoEn: ahora });
}

export function datosQueFaltan(alumno) {
  const { datos } = alumno;
  const falta = {
    primeraClase: () => !partirFecha(datos.primeraClase),
    cumpleanos: () => !leerCumpleanos(datos.cumpleanos),
    duracion: () => !OPCIONES.duracion.includes(datos.duracion),
    nivelInicial: () => !OPCIONES.nivelInicial.includes(datos.nivelInicial),
    edad: () => edadDe(datos) === null,
    bateria: () => !datos.bateria || faltaTipoDeBateria(datos)
  };
  return DATOS.filter((d) => (falta[d.id] ? falta[d.id]() : !datos[d.id]));
}

/** "duración y cumpleaños", o vacío si está todo. */
export function nombrarLoQueFalta(alumno) {
  return enumerar(datosQueFaltan(alumno).map((d) =>
    (d.id === "bateria" && faltaTipoDeBateria(alumno.datos) ? "tipo de batería" : d.corto || d.nombre.toLowerCase())));
}

// ---------- Batería ----------

export const faltaTipoDeBateria = (datos) => datos.bateria === "si" && !datos.bateriaTipo;

/** "Tiene batería electrónica (una Alesis)", o vacío si no se sabe. */
export function textoBateria(datos) {
  if (!datos.bateria) return "";
  const tiene = datos.bateria === "si" ? `Tiene batería${datos.bateriaTipo ? ` ${datos.bateriaTipo}` : ""}` : "No tiene batería";
  return tiene + (datos.bateriaDetalle ? ` (${datos.bateriaDetalle})` : "");
}

function leerTipoDeBateria(texto) {
  const t = normalizarTexto(texto);
  if (/\b(las dos|ambas)\b/.test(t)) return "acústica y electrónica";
  return [/acustic/.test(t) && "acústica", /electr|digital/.test(t) && "electrónica"].filter(Boolean).join(" y ");
}

/** Lo que queda de "sí, una electrónica Alesis" sacando si tiene y de qué tipo es. */
function tieneAlgoMas(texto) {
  return normalizarTexto(texto).replace(/\b(si|no|tiene|es|una|la|las|dos|ambas|bateria|acustica|electronica|electrica|digital|y)\b/g, "").trim() !== "";
}

/** `valor`: "si", "no", "electrónica"... Lo que no se menciona (el tipo o el detalle) queda como estaba. */
export function ponerBateria(datos, valor, detalle = "") {
  const dicho = String(valor ?? "").trim();
  if (!dicho) {
    datos.bateria = datos.bateriaTipo = datos.bateriaDetalle = "";
    return;
  }
  const extra = detalle || (tieneAlgoMas(dicho) ? dicho : "");
  const cambia = /^no\b/.test(normalizarTexto(dicho)) ? "no" : "si";
  if (cambia !== datos.bateria) datos.bateriaDetalle = "";
  datos.bateria = cambia;
  datos.bateriaTipo = cambia === "no" ? "" : leerTipoDeBateria(dicho) || leerTipoDeBateria(detalle) || datos.bateriaTipo;
  // "electrónica, una Alesis" -> "una Alesis": el tipo ya va aparte
  if (extra) {
    datos.bateriaDetalle = !tieneAlgoMas(extra) ? "" : extra
      .replace(/bater[ií]a|ac[uú]stica|electr[oó]nica|el[eé]ctrica/gi, " ").replace(/\s+/g, " ")
      .replace(/^[\s,.;:]*(s[ií](?=[\s,]))?[\s,.;:]*|[\s,.;:]+$/gi, "");
  }
}

// ---------- Edad y cumpleaños ----------
// Son dos preguntas, pero un solo dato: con el día y la edad sale el año, y desde ahí la edad se actualiza sola.

export function edadDe(datos, hoy = hoyLocal()) {
  const cumple = leerCumpleanos(datos.cumpleanos);
  const [anio, mes, dia] = hoy.split("-").map(Number);
  if (cumple?.anio) return anio - cumple.anio - (mes * 100 + dia < cumple.mes * 100 + cumple.dia ? 1 : 0);
  if (!datos.edad) return null;
  const [anioAl, mesAl, diaAl] = (datos.edadAl || hoy).split("-").map(Number);
  return Number(datos.edad) + anio - anioAl - (mes * 100 + dia < mesAl * 100 + diaAl ? 1 : 0);
}

/**
 * El cumpleaños, si cae en la semana de hoy (de lunes a domingo): { texto, hoy }. Si no, null.
 * Se avisa toda la semana porque cada alumno viene un solo día, y casi nunca es justo el de su cumpleaños.
 */
export function cumpleDeLaSemana(datos, hoy = hoyLocal()) {
  const cumple = leerCumpleanos(datos.cumpleanos);
  if (!cumple) return null;
  const [anio, mes, dia] = hoy.split("-").map(Number);
  const lugar = (new Date(anio, mes - 1, dia).getDay() + 6) % 7; // 0 = lunes
  for (let i = 0; i < 7; i++) {
    const fecha = new Date(anio, mes - 1, dia + i - lugar);
    // Armarla con el año de esa semana acomoda solo el 29 de febrero
    if (new Date(fecha.getFullYear(), cumple.mes - 1, cumple.dia).getTime() !== fecha.getTime()) continue;
    if (i === lugar) return { hoy: true, texto: `Hoy cumple ${edadDe(datos, hoy) || "años"}` };
    const cuando = i === lugar - 1 ? "ayer" : i === lugar + 1 ? "mañana" : `el ${DIAS_SEMANA[i].nombre.toLowerCase()}`;
    return { hoy: false, texto: `${i < lugar ? "Cumplió" : "Cumple"} ${cuando}` };
  }
  return null;
}

export function textoEdad(datos) {
  const edad = edadDe(datos);
  return edad === null ? "" : `${edad} ${edad === 1 ? "año" : "años"}`;
}

/** Junta el día del cumpleaños con una edad, si hay las dos cosas. */
function juntarNacimiento(datos, cumple, edad, al) {
  if (cumple && edad) {
    datos.cumpleanos = escribirCumpleanos({ ...cumple, anio: anioDeNacimiento(cumple, Number(edad), al) });
    datos.edad = datos.edadAl = "";
  } else {
    datos.edad = edad;
    datos.edadAl = edad ? al : "";
  }
}

export function ponerEdad(datos, texto, hoy = hoyLocal()) {
  const edad = String(texto ?? "").match(/\d{1,2}/)?.[0] || "";
  const cumple = leerCumpleanos(datos.cumpleanos);
  if (cumple) datos.cumpleanos = escribirCumpleanos({ ...cumple, anio: null });
  juntarNacimiento(datos, cumple, edad, hoy);
}

export function ponerCumpleanos(datos, texto, hoy = hoyLocal()) {
  const cumple = leerCumpleanos(texto);
  // La edad que ya se sabía: anotada aparte, o la que salía del cumpleaños anterior
  const [edad, al] = datos.edad ? [datos.edad, datos.edadAl || hoy] : [String(edadDe(datos, hoy) ?? ""), hoy];
  datos.cumpleanos = cumple ? escribirCumpleanos(cumple) : String(texto ?? "").trim();
  if (cumple?.anio) datos.edad = datos.edadAl = "";
  else juntarNacimiento(datos, cumple, edad, al);
}

/** Cambia de día (o a esporádico) y queda último en ese día. */
export function cambiarDeDia(alumno, dia, alumnos) {
  if (alumno.dia === dia) return;
  alumno.orden = crearAlumno("", dia, alumnos).orden;
  alumno.dia = dia;
}

/** Completa la ficha con lo que se dictó todo junto. Devuelve los nombres de lo que cambió. */
export function completarDatos(alumno, dicho, alumnos) {
  const { datos } = alumno;
  const poner = {
    primeraClase: (v) => (datos.primeraClase = normalizarFecha(v, true)),
    duracion: (v) => (datos.duracion = elegirOpcion("duracion", v)),
    edad: (v) => ponerEdad(datos, v),
    cumpleanos: (v) => ponerCumpleanos(datos, v),
    bateria: (v) => ponerBateria(datos, v, dicho.bateriaDetalle || ""),
    otrosInstrumentos: (v) => (datos.otrosInstrumentos = limpiarInstrumentos(v)),
    nivelInicial: (v) => (datos.nivelInicial = elegirOpcion("nivelInicial", v))
  };
  const listo = [];
  for (const d of DATOS) {
    const valor = String(dicho[d.id] ?? "").trim();
    const sirve = {
      primeraClase: () => partirFecha(normalizarFecha(valor, true)),
      cumpleanos: () => leerCumpleanos(valor),
      duracion: () => elegirOpcion(d.id, valor),
      nivelInicial: () => elegirOpcion(d.id, valor)
    }[d.id];
    if (!valor || (sirve && !sirve())) continue;
    poner[d.id](valor);
    listo.push(d.corto || d.nombre.toLowerCase());
  }
  for (const titulo of dicho.pedidos || []) {
    const cancion = identificarCancion(titulo, "", alumnos);
    if (buscarCancion(alumno.pedidos, cancion.titulo) || buscarCancion(alumno.repertorio, cancion.titulo)) continue;
    alumno.pedidos.push({ id: generarId(), titulo: cancion.titulo, artista: cancion.artista });
    listo.push("una canción que pidió");
  }
  for (const nota of dicho.notas || []) {
    if (!String(nota).trim() || alumno.notas.some((n) => normalizarTexto(n.texto) === normalizarTexto(nota))) continue;
    alumno.notas.push({ id: generarId(), texto: String(nota).trim() });
    listo.push("algo para tener en cuenta");
  }
  return [...new Set(listo)];
}

/** "no" y parecidos quedan como "Ninguno", así se ve que ya se preguntó. */
export function limpiarInstrumentos(texto) {
  const t = String(texto ?? "").trim();
  return /^(no|nada|ningun[oa]?)( toca)?( (nada|ningun[oa]?|otr[oa]|mas))?( instrumento)?$/.test(normalizarTexto(t)) ? "Ninguno" : t;
}

export function marcasDeAlumno(marcas, alumnoId) {
  return new Map(marcas.filter((m) => m.alumnoId === alumnoId).map((m) => [m.ref, m]));
}

/** Lo que no está en el Método, en el orden en que se fue sumando: al leerlo de la base viene mezclado. */
export function extrasDe(marcas, bloque = null) {
  return [...marcas.values()].filter((m) => m.ref.startsWith("extra-") && (!bloque || m.bloque === bloque))
    .sort((x, y) => String(x.fecha || "").localeCompare(String(y.fecha || "")));
}

export function crearMarca(alumnoId, ref, estado, nota = "", extra = {}) {
  return { key: `${alumnoId}::${ref}`, alumnoId, ref, estado, nota, fecha: ahoraLocalISO(), ...extra };
}

// ---------- Canciones ----------

const coincide = (cancion, norm) =>
  normalizarTexto(cancion.titulo) === norm || (cancion.alias || []).some((alias) => normalizarTexto(alias) === norm);

/** Todas las que se conocen: las del catálogo y las que ya tiene algún alumno, sin repetir. */
export function cancionesConocidas(alumnos) {
  const vistas = new Map();
  for (const c of [...CATALOGO_SEMILLA, ...alumnos.flatMap((a) => a.repertorio)]) {
    const clave = normalizarTexto(c.titulo);
    if (!vistas.has(clave)) vistas.set(clave, c);
  }
  return [...vistas.values()];
}

/** Cuántas letras hay que cambiar para pasar de una palabra a la otra. */
function letrasDistintas(a, b) {
  let fila = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i];
    for (let j = 1; j <= b.length; j++) {
      nueva[j] = Math.min(nueva[j - 1] + 1, fila[j] + 1, fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    fila = nueva;
  }
  return fila[b.length];
}

/**
 * Escribe bien el título si la canción ya se conoce, aunque tenga errores ("costunbres arjentinas") o diga de quién es.
 * `conocida` dice si la encontró.
 */
export function identificarCancion(titulo, artista, alumnos) {
  const limpio = String(titulo).trim();
  const norm = normalizarTexto(limpio);
  const mismoArtista = (c) => !artista || !c.artista || normalizarTexto(c.artista) === normalizarTexto(artista);
  const lista = cancionesConocidas(alumnos).filter(mismoArtista);
  const nombres = (c) => [c.titulo, ...(c.alias || [])].map(normalizarTexto);
  // "flaca de calamaro": lo que sobra después del título es parte del nombre del artista
  const conArtista = (c) => c.artista && nombres(c).some((n) =>
    norm.startsWith(`${n} `) && ` ${normalizarTexto(c.artista)} `.includes(` ${norm.slice(n.length + 1).replace(/^de /, "")} `));
  const margen = norm.length < 5 ? 0 : norm.length < 9 ? 1 : norm.length < 15 ? 2 : 3;
  const parecida = () => lista
    .map((c) => ({ c, distancia: Math.min(...nombres(c).map((n) => (Math.abs(n.length - norm.length) > margen ? 99 : letrasDistintas(n, norm)))) }))
    .filter((x) => x.distancia <= margen)
    .sort((x, y) => x.distancia - y.distancia)[0]?.c;

  const conocida = lista.find((c) => coincide(c, norm)) || lista.find(conArtista) || parecida();
  if (conocida) return { titulo: conocida.titulo, artista: conocida.artista || artista || "", conocida: true };
  return { titulo: limpio.charAt(0).toUpperCase() + limpio.slice(1), artista: artista || "", conocida: false };
}

/** Las que empiezan o tienen eso en el título, para elegir mientras escribe. */
export function sugerirCanciones(texto, alumno, alumnos, cuantas = 6) {
  const norm = normalizarTexto(texto);
  if (norm.length < 2) return [];
  const yaTiene = new Set(alumno.repertorio.map((c) => normalizarTexto(c.titulo)));
  const puntaje = (c) => {
    const titulo = normalizarTexto(c.titulo);
    if (titulo.startsWith(norm)) return 0;
    if (titulo.includes(` ${norm}`)) return 1;
    return normalizarTexto(c.artista || "").startsWith(norm) ? 2 : 9;
  };
  return cancionesConocidas(alumnos).filter((c) => !yaTiene.has(normalizarTexto(c.titulo)) && puntaje(c) < 9)
    .sort((x, y) => puntaje(x) - puntaje(y) || x.titulo.localeCompare(y.titulo)).slice(0, cuantas);
}

/** Una lista escrita o pegada: una canción por renglón o separadas por comas. Saca guiones y números de adelante. */
export function partirLista(texto) {
  return String(texto).split(/[\n,;•]+/).map((t) => t.replace(/^\s*(?:[-–*]|\d+\s*[.)-])\s*/, "").replace(/[\s.]+$/, "").trim()).filter(Boolean);
}

/** Las que pidió, una por coma. Si así como está escrita es una sola que se conoce ("Hello, Goodbye"), queda entera. */
export function separarPedidos(texto, alumnos) {
  const entera = identificarCancion(texto, "", alumnos);
  const canciones = entera.conocida ? [entera] : partirLista(texto).map((t) => identificarCancion(t, "", alumnos));
  return canciones.map(({ titulo, artista }) => ({ id: generarId(), titulo, artista }));
}

/** La suma al final del repertorio y la saca de los pedidos. Devuelve false si ya la tenía. */
export function sumarCancion(alumno, { titulo, artista = "", fecha = "" }) {
  if (buscarCancion(alumno.repertorio, titulo, artista)) return false;
  alumno.repertorio.push({ id: generarId(), titulo, artista, fecha, nivel: 0, nota: "" });
  alumno.pedidos = alumno.pedidos.filter((p) => normalizarTexto(p.titulo) !== normalizarTexto(titulo));
  return true;
}

function buscarCancion(lista, titulo, artista) {
  const norm = normalizarTexto(titulo);
  return lista.find((c) =>
    normalizarTexto(c.titulo) === norm &&
    (!artista || !c.artista || normalizarTexto(c.artista) === normalizarTexto(artista))
  );
}

/**
 * Se guardan en el orden en que las fueron viendo, y se muestran al revés: la última arriba, con el 1.
 * Devuelve [{ cancion, numero, lugar }]; `lugar` es la posición en `alumno.repertorio`.
 */
export function deLaUltimaALaPrimera(repertorio) {
  return repertorio.map((cancion, lugar) => ({ cancion, lugar, numero: repertorio.length - lugar })).toReversed();
}

export function detalleCancion(c, larga = false) {
  return [formatearFecha(c.fecha, larga), c.nota && `(${c.nota})`].filter(Boolean).join(" ");
}

// ---------- Cambios con Deshacer ----------

function mismoContenido(a, b) {
  const ordenar = (v) => {
    if (Array.isArray(v)) return v.map(ordenar);
    if (!v || typeof v !== "object") return v;
    return Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordenar(v[k])]));
  };
  const texto = (r) => JSON.stringify(ordenar({ ...r, modificadoEn: "" }));
  return texto(a) === texto(b);
}

/**
 * Descarta lo que quedaría igual y calcula cómo volver atrás.
 * ops: [{ store: "alumnos" | "marcas", op: "put" | "delete", value?, key? }]
 */
export function prepararCambio(ops, estado) {
  const claveDe = { alumnos: "id", marcas: "key" };
  const reales = [];
  const deshacer = [];
  for (const o of ops) {
    const key = o.op === "put" ? o.value[claveDe[o.store]] : o.key;
    const previo = estado[o.store].find((r) => r[claveDe[o.store]] === key);
    if (o.op === "put" ? previo && mismoContenido(previo, o.value) : !previo) continue;
    reales.push(o.op === "put" && o.store === "alumnos" ? { ...o, value: { ...o.value, modificadoEn: ahoraLocalISO() } } : o);
    deshacer.push(previo ? { store: o.store, op: "put", value: clonar(previo) } : { store: o.store, op: "delete", key });
  }
  return { ops: reales, deshacer };
}

// ---------- Lo que sabe del Método ----------

/**
 * Operaciones para marcar una parte del Método.
 * pedido: { modulo, alcance: "modulo" | "grupo" | "bloque" | "ritmos", grupo, bloqueLista, numeros, estado, nota }
 */
export function marcarMetodo(estado, alumnoId, pedido) {
  const res = resolverAccionMetodo(pedido);
  if (!res.ok) throw new Error(res.error);
  const marcas = marcasDeAlumno(estado.marcas, alumnoId);
  const previas = new Map(marcas);
  const conNota = pedido.estado === "nada" ? [] : res.limpiarRefs.map((ref) => previas.get(ref)).filter((m) => m?.nota);

  for (const ref of res.limpiarRefs) marcas.delete(ref);
  // Marcar todo no borra las aclaraciones que ya tenía cada número
  for (const m of [...res.marcas, ...conNota.map((x) => ({ ...x, estado: pedido.estado }))]) {
    // "Sin ver" se guarda solo si tapa algo ya marcado más arriba; si no, alcanza con borrar la marca
    if (m.estado === "nada" && obtenerEstadoHeredado(m.ref, marcas).estado === "nada") marcas.delete(m.ref);
    // Volver a tocar "Todo" (por ejemplo, cuando el Método suma ejercicios) no borra lo que decía el bloque
    else marcas.set(m.ref, crearMarca(alumnoId, m.ref, m.estado, m.nota || (["modulo", "grupo"].includes(pedido.alcance) && m.estado !== "nada" && previas.get(m.ref)?.nota) || ""));
  }
  return [
    ...[...marcas.values()].map((value) => ({ store: "marcas", op: "put", value })),
    ...[...previas.keys()].filter((ref) => !marcas.has(ref)).map((ref) => ({ store: "marcas", op: "delete", key: `${alumnoId}::${ref}` }))
  ];
}

/** Saca de las fichas lo que ya no está en el Método. Si venía de un "Todo", queda anotado aparte y el "Todo" sigue. */
export function sacarRetirados(estado, alumnoIds) {
  return alumnoIds.flatMap((id) => {
    const marcas = marcasDeAlumno(estado.marcas, id);
    return retiradosDelMetodo(marcas).map(({ ref }) => obtenerEstadoHeredado(ref, marcas).estado === "nada"
      ? { store: "marcas", op: "delete", key: `${id}::${ref}` }
      : { store: "marcas", op: "put", value: crearMarca(id, ref, "nada") });
  });
}

/** Algo que no está en el Método. Si es el link de un ritmo armado en el creador, queda con su nombre y se puede abrir. */
export function crearExtra(alumnoId, texto, bloque) {
  const { nombre, link } = leerLinkDelMetodo(texto) || { nombre: texto };
  return crearMarca(alumnoId, `extra-${generarId().slice(0, 8)}`, "bien", "", { titulo: nombre, bloque, ...(link && { link }) });
}

// ---------- Versión 2 (Fills era una lista de 46) ----------

/**
 * Quien tenía Fills entero con "Todo" queda con esos 46 marcados uno por uno. Así no aparecen como sabidos
 * los que el Método sumó el 28/12/2026, ni se pierden los que pasaron a Más fills. Lo marcado de a uno no se toca.
 */
export function separarFills({ alumnos, marcas }) {
  const deAntes = ["fills", "mas-fills"].flatMap(refsInternasDeModulo).filter((ref) => itemsByRef.has(ref) && !itemsByRef.get(ref).desde);
  const enteras = marcas.filter((m) => m.ref === "modulo-fills");
  const yaTiene = new Set(marcas.map((m) => m.key));
  const sueltas = enteras.flatMap((m) => deAntes
    .map((ref) => ({ ...crearMarca(m.alumnoId, ref, m.estado), fecha: m.fecha }))
    .filter((nueva) => !yaTiene.has(nueva.key)));
  const notas = new Map(enteras.filter((m) => m.nota).map((m) => [m.alumnoId, m.nota]));
  return {
    alumnos: alumnos.map((a) => (notas.has(a.id) && !a.aclaraciones?.fills ? { ...a, aclaraciones: { ...a.aclaraciones, fills: notas.get(a.id) } } : a)),
    marcas: [...marcas.filter((m) => !enteras.includes(m)), ...sueltas]
  };
}

// ---------- Versión 1 (clase por clase) ----------

/**
 * Convierte los datos de la versión 1: el repertorio sale de las clases, en el orden en que se vieron.
 * Los pedidos sin alumno, las actividades sueltas y las fotos no tienen lugar en la ficha.
 */
export function migrarDesdeV1({ alumnos, clases = [], marcas = [], canciones = [], pedidos = [] }) {
  const porId = new Map(canciones.map((c) => [c.id, c]));
  const aNota = (t) => ({ id: generarId(), texto: String(t) });

  return {
    alumnos: alumnos.map((a) => {
      const f = a.ficha || {};
      const repertorio = [];
      const sumar = (titulo, artista, fecha, nota) => {
        const previa = buscarCancion(repertorio, titulo, artista);
        if (previa) previa.nota = nota || previa.nota;
        else repertorio.push({ id: generarId(), titulo, artista, fecha, nivel: 0, nota });
      };
      for (const id of f.repertorioPrevio || []) if (porId.has(id)) sumar(porId.get(id).titulo, porId.get(id).artista || "", "", "");
      const suyas = clases.filter((c) => c.alumnoId === a.id).sort((x, y) => x.fecha.localeCompare(y.fecha));
      for (const clase of suyas) {
        for (const it of clase.items || []) {
          if (it.bloque !== "repertorio") continue;
          const c = porId.get(it.cancionId);
          const titulo = c?.titulo || it.texto;
          if (titulo) sumar(titulo, c?.artista || it.artista || "", clase.fecha.slice(0, 7), it.nota || "");
        }
      }
      return completarAlumno({
        id: a.id,
        nombre: a.nombre,
        dia: a.dia,
        orden: a.orden,
        archivado: a.estado === "archivado",
        creadoEn: a.creadoEn || "",
        modificadoEn: a.modificadoEn || "",
        datos: {
          duracion: { 30: "Media hora", 60: "1 hora" }[f.duracion] || "",
          bateria: f.bateriaEnCasa === true ? "si" : f.bateriaEnCasa === false ? "no" : "",
          cumpleanos: [f.cumpleanos, f.nacimiento].filter(Boolean).join(" · "),
          nivelInicial: f.nivelInicial || ""
        },
        notas: [f.historia, ...(f.datosCuriosos || []).map((d) => d.texto)].filter(Boolean).map(aNota),
        pedidos: pedidos.filter((p) => p.alumnoId === a.id).map((p) => ({ id: p.id, titulo: p.cancion })),
        repertorio
      });
    }),
    marcas: marcas.map((m) => (m.ref.startsWith("extra-") ? { bloque: "ritmos", ...m } : m))
  };
}
