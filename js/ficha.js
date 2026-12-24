// La ficha del alumno: qué datos tiene y cómo se modifican (SIN pantalla, se prueba con `node --test`).
// Todo cambio dictado pasa por `planificar`: valida el lote entero, arma la vista previa y no escribe nada.

import { CATALOGO_SEMILLA } from "../data/catalogo-canciones.js";
import { ACCIONES_VALIDAS } from "../data/reglas-ia.js";
import {
  bloqueDeModulo,
  buscarModulo,
  itemsByRef,
  nombreModuloConNumero,
  obtenerEstadoHeredado,
  resolverAccionMetodo,
  simplificarAccionMetodo
} from "./metodo-helper.js";
import {
  ahoraLocalISO,
  anioDeNacimiento,
  clonar,
  enumerar,
  enumerarNumeros,
  escribirCumpleanos,
  ESPORADICO,
  formatearFecha,
  generarId,
  hoyLocal,
  leerCumpleanos,
  nombreDiaPorId,
  normalizarFecha,
  normalizarTexto,
  TODOS_LOS_DIAS
} from "./utils.js";

export const BLOQUES = [
  { id: "repertorio", nombre: "Repertorio" },
  { id: "ritmos", nombre: "Ritmos" },
  { id: "breaks", nombre: "Breaks" },
  { id: "estilos", nombre: "Estilos" },
  { id: "tecnica", nombre: "Técnica" }
];
const BLOQUES_METODO = ["ritmos", "breaks", "estilos", "tecnica"];

// Cómo sale una canción. 0 = sin definir
export const NIVELES = ["", "Recién empieza", "Hay que reforzar", "Sale bien", "Sale muy bien"];

// Lo que hay que saber de cada alumno. Mientras falta, aparece en amarillo con la pregunta para hacerle.
export const DATOS = [
  { id: "primeraClase", nombre: "Primera clase", pregunta: "¿Cuándo arrancó?" },
  { id: "duracion", nombre: "Duración", pregunta: "¿Media hora, una hora?" },
  { id: "edad", nombre: "Edad", pregunta: "¿Cuántos años tenés?" },
  { id: "cumpleanos", nombre: "Cumpleaños", pregunta: "¿Cuándo cumplís?" },
  { id: "bateria", nombre: "Batería en casa", corto: "batería", pregunta: "¿Tenés batería?" },
  { id: "otrosInstrumentos", nombre: "Otros instrumentos", pregunta: "¿Tocás algún otro?" },
  { id: "nivelInicial", nombre: "Con qué nivel llegó", corto: "nivel con que llegó", pregunta: "¿Desde cero? ¿Ya tocaba?" }
];

// Cómo pide la IA lo del Método, y a qué equivale en `resolverAccionMetodo`
const ALCANCE_METODO = { metodoCompleto: "modulo", metodoParte: "bloque" };
const dijoTodo = (texto) => /\b(tod[oa]s?|enter[oa]s?|complet\w*|terminad\w*)\b/.test(normalizarTexto(texto));

const TEXTO_ESTADO = { bien: "Visto", proceso: "Todavía no sale", nada: "Sin ver" };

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
      ...(cumple && { cumpleanos: escribirCumpleanos(cumple) })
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

/** "no" y parecidos quedan como "Ninguno", así se ve que ya se preguntó. */
export function limpiarInstrumentos(texto) {
  const t = String(texto ?? "").trim();
  return /^(no|nada|ningun[oa]?)( toca)?( (nada|ningun[oa]?|otr[oa]|mas))?( instrumento)?$/.test(normalizarTexto(t)) ? "Ninguno" : t;
}

export function marcasDeAlumno(marcas, alumnoId) {
  return new Map(marcas.filter((m) => m.alumnoId === alumnoId).map((m) => [m.ref, m]));
}

export function crearMarca(alumnoId, ref, estado, nota = "", extra = {}) {
  return { key: `${alumnoId}::${ref}`, alumnoId, ref, estado, nota, fecha: hoyLocal(), ...extra };
}

function nombreDePila(nombre) {
  return String(nombre).trim().match(/^((el|la)\s+)?\S*/i)[0]; // "El Negro" es un apodo, va entero
}

// ---------- Canciones ----------

const coincide = (cancion, norm) =>
  normalizarTexto(cancion.titulo) === norm || (cancion.alias || []).some((alias) => normalizarTexto(alias) === norm);

/** Escribe bien el título si la canción ya se conoce, por el catálogo o por otro alumno. */
export function identificarCancion(titulo, artista, alumnos) {
  const limpio = String(titulo).trim();
  const norm = normalizarTexto(limpio);
  const mismoArtista = (c) => !artista || !c.artista || normalizarTexto(c.artista) === normalizarTexto(artista);
  const conocida = [...CATALOGO_SEMILLA, ...alumnos.flatMap((a) => a.repertorio)].find((c) => coincide(c, norm) && mismoArtista(c));
  if (conocida) return { titulo: conocida.titulo, artista: conocida.artista || artista || "" };
  return { titulo: limpio.charAt(0).toUpperCase() + limpio.slice(1), artista: artista || "" };
}

function buscarCancion(lista, titulo, artista) {
  const norm = normalizarTexto(titulo);
  return lista.find((c) =>
    normalizarTexto(c.titulo) === norm &&
    (!artista || !c.artista || normalizarTexto(c.artista) === normalizarTexto(artista))
  );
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

// ---------- Lo que se dicta ----------

/** Un renglón por cada grupo de números que quedó igual: "Etapa 4 · Bombo en la y del 2 · 1, 2 y 3". */
function describirMarcas({ modulo, marcas }) {
  const juntas = new Map();
  for (const marca of marcas) {
    const item = itemsByRef.get(marca.ref);
    const frase = modulo.grupos?.find((g) => g.ref === marca.ref || g.items.includes(item));
    const clave = item ? `${marca.estado}|${marca.nota}|${frase?.ref || ""}` : marca.ref;
    if (!juntas.has(clave)) juntas.set(clave, { marca, frase, items: [] });
    if (item) juntas.get(clave).items.push(item);
  }
  return [...juntas.values()].map(({ marca, frase, items }) => {
    let que = "todo";
    if (items.length === 1 && items[0].nombre) que = `${items[0].n}. ${items[0].nombre}`;
    else if (items.length > 0) que = enumerarNumeros(items.map((it) => it.n));
    return {
      texto: [nombreModuloConNumero(modulo), frase?.nombre, que].filter(Boolean).join(" · "),
      nota: TEXTO_ESTADO[marca.estado] + (marca.nota ? ` (${marca.nota})` : "")
    };
  });
}

/**
 * Valida un lote de acciones (todo o nada) SIN guardar.
 * Todo va a `alumnoActivoId`, salvo que el lote cree o abra a otro alumno (lo que sigue es de ese)
 * o que una acción traiga su propio `alumnoId`.
 * `dicho` es lo que se dictó: si la IA nombra un módulo sin decir qué parte, ahí se ve si era entero.
 */
export function planificar(acciones, { estado, alumnoActivoId = null, tablas = { alumnos: {}, canciones: {} }, dicho = "" }) {
  if (!Array.isArray(acciones) || acciones.length === 0) return { ok: false, error: "No entendí qué anotar." };

  const alumnos = new Map(estado.alumnos.map((a) => [a.id, clonar(a)]));
  const marcas = new Map(estado.marcas.map((m) => [m.key, clonar(m)]));
  const creados = new Map(); // nombre o código que usó la IA -> id del alumno creado en este lote
  const renglones = [];
  let destinoId = alumnoActivoId;
  let abrir = null;

  const buscarAlumno = (raw) => {
    if (!raw) return alumnos.get(destinoId) || null;
    return alumnos.get(tablas.alumnos[raw] || creados.get(normalizarTexto(String(raw))) || raw) || null;
  };
  const texto = (v) => String(v ?? "").trim();
  const error = (mensaje) => ({ ok: false, error: mensaje });

  for (const original of acciones) {
    const alcance = ALCANCE_METODO[original?.tipo];
    const acc = alcance ? { ...original, tipo: "metodo", alcance } : original;
    if (!acc || !ACCIONES_VALIDAS.includes(acc.tipo)) return error("No entendí qué anotar.");
    const al = buscarAlumno(acc.alumnoId);
    if (acc.alumnoId && !al && acc.tipo !== "crearAlumno") return error("No encontré a ese alumno.");
    if (!al && acc.tipo !== "crearAlumno") return error("Primero abrí un alumno, o decime de quién es.");
    const anotar = (bloque, txt, nota = "", alumnoId = al.id) => renglones.push({ alumnoId, bloque, texto: txt, nota });

    switch (acc.tipo) {
      case "crearAlumno": {
        const nombre = texto(acc.nombre);
        if (!nombre) return error("¿Cómo se llama el alumno nuevo?");
        const repetido = [...alumnos.values()].find((a) => normalizarTexto(a.nombre) === normalizarTexto(nombre));
        if (repetido) return error(`Ya hay un alumno que se llama ${repetido.nombre}. Sumale una inicial para distinguirlos.`);
        const dia = TODOS_LOS_DIAS.some((d) => d.id === acc.dia) ? acc.dia : ESPORADICO;
        const nuevo = crearAlumno(nombre, dia, [...alumnos.values()]);
        alumnos.set(nuevo.id, nuevo);
        for (const alias of [nombre, nombreDePila(nombre), acc.alumnoId]) if (alias) creados.set(normalizarTexto(alias), nuevo.id);
        destinoId = abrir = nuevo.id;
        anotar("alumno", `Alumno nuevo: ${nombre}`, nombreDiaPorId(dia), nuevo.id);
        break;
      }

      case "abrirAlumno": {
        destinoId = abrir = al.id;
        break;
      }

      case "moverAlumno": {
        if (!TODOS_LOS_DIAS.some((d) => d.id === acc.dia)) return error("¿A qué día lo paso?");
        if (al.dia !== acc.dia) {
          al.orden = crearAlumno("", acc.dia, [...alumnos.values()]).orden;
          al.dia = acc.dia;
        }
        anotar("alumno", acc.dia === ESPORADICO ? "Pasa a esporádico" : `Pasa al ${nombreDiaPorId(acc.dia).toLowerCase()}`);
        break;
      }

      case "cancion": {
        const porId = acc.cancionId && al.repertorio.find((c) => c.id === tablas.canciones[acc.cancionId]);
        if (acc.cancionId && !porId && !texto(acc.titulo)) return error("No encontré esa canción en su repertorio.");
        let cancion = porId;
        let nueva = false;
        if (porId) {
          if (texto(acc.titulo)) Object.assign(cancion, identificarCancion(acc.titulo, texto(acc.artista), [...alumnos.values()]));
        } else {
          if (!texto(acc.titulo)) return error("¿Qué canción es?");
          const id = identificarCancion(acc.titulo, texto(acc.artista), [...alumnos.values()]);
          cancion = buscarCancion(al.repertorio, id.titulo, id.artista);
          if (!cancion) {
            nueva = true;
            cancion = { id: generarId(), ...id, fecha: "", nivel: 0, nota: "" };
            al.repertorio.push(cancion);
          }
        }

        const nivel = Number(acc.nivel);
        const notaVieja = cancion.nota;
        if (nivel >= 1 && nivel <= 4) {
          // Si cambió cómo sale, la aclaración vieja ("le cuesta el final") ya no vale
          if (nivel !== cancion.nivel) cancion.nota = "";
          cancion.nivel = nivel;
        }
        if (texto(acc.nota)) cancion.nota = texto(acc.nota);
        if (acc.fecha === "hoy") {
          if (nueva) cancion.fecha = hoyLocal().slice(0, 7);
        } else if (texto(acc.fecha)) {
          cancion.fecha = normalizarFecha(acc.fecha);
        }

        const pos = Number(acc.posicion);
        if (pos >= 1) {
          al.repertorio.splice(al.repertorio.indexOf(cancion), 1);
          al.repertorio.splice(Math.min(pos - 1, al.repertorio.length), 0, cancion);
        }

        const pedido = buscarCancion(al.pedidos, cancion.titulo, cancion.artista);
        if (pedido) al.pedidos.splice(al.pedidos.indexOf(pedido), 1);

        const detalle = [
          NIVELES[cancion.nivel],
          detalleCancion(cancion),
          notaVieja && !cancion.nota && `se borra la aclaración «${notaVieja}»`,
          pedido && "la había pedido"
        ].filter(Boolean).join(" · ");
        anotar("repertorio", `${al.repertorio.indexOf(cancion) + 1}. ${cancion.titulo}`, detalle);
        break;
      }

      case "quitarCancion": {
        const cancion = al.repertorio.find((c) => c.id === tablas.canciones[acc.cancionId]) ||
          buscarCancion(al.repertorio, texto(acc.titulo));
        if (!cancion) return error("No encontré esa canción en su repertorio.");
        al.repertorio.splice(al.repertorio.indexOf(cancion), 1);
        anotar("repertorio", `Quitar ${cancion.titulo}`);
        break;
      }

      case "metodo": {
        const simples = simplificarAccionMetodo(acc);
        const mod = buscarModulo(simples[0]?.modulo ?? acc.modulo);
        if (!mod) return error("No reconocí de qué parte del Método es.");
        const bloque = bloqueDeModulo(mod);
        const aclaracion = texto(acc.notaModulo);
        const pedidos = simples.filter((x) => x.numeros?.length > 0 || ["modulo", "grupo", "bloque"].includes(x.alcance));
        if (pedidos.length === 0 && dijoTodo(dicho)) pedidos.push({ ...acc, modulo: mod.id, alcance: "modulo" });
        if (pedidos.length === 0 && !aclaracion) return error(`¿Qué números de ${nombreModuloConNumero(mod)}? Si es entero, decime «todo».`);

        for (const pedido of pedidos) {
          const res = resolverAccionMetodo({ ...pedido, estado: pedido.estado || "bien" });
          if (!res.ok) return res;
          for (const ref of res.limpiarRefs) marcas.delete(`${al.id}::${ref}`);
          for (const m of res.marcas) {
            const propias = marcasDeAlumno([...marcas.values()], al.id);
            // "Sin ver" se guarda solo si tapa algo ya marcado más arriba; si no, alcanza con borrar la marca
            if (m.estado === "nada" && obtenerEstadoHeredado(m.ref, propias).estado === "nada") marcas.delete(`${al.id}::${m.ref}`);
            else marcas.set(`${al.id}::${m.ref}`, crearMarca(al.id, m.ref, m.estado, m.nota));
          }
          for (const r of describirMarcas(res)) anotar(bloque, r.texto, r.nota);
        }
        if (aclaracion) {
          al.aclaraciones[mod.id] = aclaracion;
          anotar(bloque, nombreModuloConNumero(mod), `(${aclaracion})`);
        }
        break;
      }

      case "extra": {
        const titulo = texto(acc.titulo);
        if (!titulo) return error("¿Cómo se llama ese ejercicio?");
        const previa = [...marcas.values()].find((m) =>
          m.alumnoId === al.id && m.ref.startsWith("extra-") && normalizarTexto(m.titulo) === normalizarTexto(titulo));
        const bloque = BLOQUES_METODO.includes(acc.bloque) ? acc.bloque : previa?.bloque || "ritmos";
        const ref = previa?.ref || `extra-${generarId().slice(0, 8)}`;
        const estadoExtra = acc.estado || previa?.estado || "bien";
        if (estadoExtra === "nada") marcas.delete(`${al.id}::${ref}`);
        else marcas.set(`${al.id}::${ref}`, crearMarca(al.id, ref, estadoExtra, texto(acc.nota), { titulo: previa?.titulo || titulo, bloque }));
        anotar(bloque, estadoExtra === "nada" ? `Quitar ${titulo}` : titulo, estadoExtra === "nada" ? "" : `${TEXTO_ESTADO[estadoExtra]}${texto(acc.nota) ? ` (${texto(acc.nota)})` : ""}`);
        break;
      }

      case "dato": {
        const dato = DATOS.find((d) => d.id === acc.campo);
        if (!dato) return error("No entendí qué dato es.");
        const valor = texto(acc.valor);
        if (dato.id === "bateria") {
          ponerBateria(al.datos, valor, texto(acc.nota));
          anotar("datos", textoBateria(al.datos) || "Batería: sin dato", faltaTipoDeBateria(al.datos) ? "Falta saber si es acústica o electrónica" : "");
        } else if (dato.id === "edad") {
          ponerEdad(al.datos, valor);
          anotar("datos", `Edad: ${textoEdad(al.datos) || "sin dato"}`, leerCumpleanos(al.datos.cumpleanos)?.anio ? `Cumple el ${al.datos.cumpleanos}` : "");
        } else if (dato.id === "cumpleanos") {
          ponerCumpleanos(al.datos, valor);
          anotar("datos", `Cumpleaños: ${al.datos.cumpleanos || "sin dato"}`, textoEdad(al.datos));
        } else {
          const limpiar = { primeraClase: normalizarFecha, otrosInstrumentos: limpiarInstrumentos }[dato.id];
          al.datos[dato.id] = limpiar ? limpiar(valor) : valor;
          anotar("datos", `${dato.nombre}: ${formatearFecha(al.datos[dato.id], true) || "sin dato"}`);
        }
        break;
      }

      case "nota": {
        const nota = texto(acc.nota) || texto(acc.valor);
        if (!nota) return error("¿Qué querés que recuerde?");
        if (!al.notas.some((n) => normalizarTexto(n.texto) === normalizarTexto(nota))) al.notas.push({ id: generarId(), texto: nota });
        anotar("datos", nota, "Para tener en cuenta");
        break;
      }

      case "pedido": {
        if (!texto(acc.titulo)) return error("¿Qué canción pidió?");
        const id = identificarCancion(acc.titulo, texto(acc.artista), [...alumnos.values()]);
        if (buscarCancion(al.repertorio, id.titulo, id.artista)) {
          anotar("repertorio", id.titulo, "La pidió, pero ya está en su repertorio");
        } else {
          if (!buscarCancion(al.pedidos, id.titulo, id.artista)) al.pedidos.push({ id: generarId(), ...id });
          anotar("repertorio", id.titulo, "Pidió esta canción");
        }
        break;
      }

      case "quitarPedido": {
        const pedido = buscarCancion(al.pedidos, identificarCancion(texto(acc.titulo), "", [...alumnos.values()]).titulo);
        if (!pedido) return error("No encontré ese pedido.");
        al.pedidos.splice(al.pedidos.indexOf(pedido), 1);
        anotar("repertorio", pedido.titulo, "Ya no la pide");
        break;
      }
    }
  }

  const ops = [
    ...[...alumnos.values()].map((value) => ({ store: "alumnos", op: "put", value })),
    ...[...marcas.values()].map((value) => ({ store: "marcas", op: "put", value })),
    ...estado.marcas.filter((m) => !marcas.has(m.key)).map((m) => ({ store: "marcas", op: "delete", key: m.key }))
  ];
  const nombres = Object.fromEntries([...alumnos.values()].map((a) => [a.id, a.nombre]));
  return { ok: true, plan: { ...prepararCambio(ops, estado), renglones, nombres, abrir } };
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
