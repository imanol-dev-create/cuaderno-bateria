// Conexión con Gemini. No guarda nada. Son dos consultas distintas:
// - `interpretar` pasa lo dictado a acciones. De los alumnos salen el nombre de pila y el día, y las canciones del abierto.
// - `responder` contesta preguntas. Sale además todo lo que dicen las fichas, menos los apellidos y los cumpleaños:
//   en su lugar va una marca ({nombre:a3}, {cumple:a3}) que se completa acá, cuando vuelve la respuesta.

import { CATALOGO_SEMILLA } from "../data/catalogo-canciones.js";
import {
  GEMINI_API_BASE, GEMINI_MODEL, GEMINI_RESPONSE_SCHEMA, construirPromptPreguntas, construirSystemPrompt
} from "../data/reglas-ia.js";
import {
  datosQueFaltan, detalleCancion, edadDe, marcasDeAlumno, NIVELES, nombrarLoQueFalta, nombreDePila, textoEdad
} from "./ficha.js";
import { generarResumenParaIA, modulosById, nombreModuloConNumero, vistoDelModulo } from "./metodo-helper.js";
import {
  diaDeHoy, enumerar, ESPORADICO, formatearFecha, hoyLocal, leerCumpleanos, minutosDe,
  nombreDeMes, nombreDiaPorId, normalizarTexto, TODOS_LOS_DIAS
} from "./utils.js";

let instrucciones = null;

function obtenerInstrucciones() {
  const canciones = () => CATALOGO_SEMILLA.map((c) => {
    const alias = c.alias?.length ? ` (también: ${c.alias.join(", ")})` : "";
    return `${c.titulo}${c.artista ? `, de ${c.artista}` : ""}${alias}`;
  }).join("\n");
  instrucciones ??= construirSystemPrompt(generarResumenParaIA(), canciones());
  return instrucciones;
}

/** Contexto mínimo, con códigos cortos (a1, c1) en lugar de los identificadores internos. */
export function construirContexto({ estado, alumnoActivoId }) {
  const tablas = { alumnos: {}, canciones: {} };
  const lista = estado.alumnos.map((a, i) => {
    tablas.alumnos[`a${i + 1}`] = a.id;
    return `a${i + 1}: ${nombreDePila(a.nombre)} (${nombreDiaPorId(a.dia).toLowerCase()}${a.archivado ? ", archivado" : ""})`;
  });

  const lineas = [`HOY: ${hoyLocal()}`];
  const abierto = estado.alumnos.find((a) => a.id === alumnoActivoId);
  if (abierto) {
    const codigo = Object.keys(tablas.alumnos).find((k) => tablas.alumnos[k] === abierto.id);
    const repertorio = abierto.repertorio.map((c, i) => {
      tablas.canciones[`c${i + 1}`] = c.id;
      return `c${i + 1}: ${c.titulo}${c.nivel ? ` (${NIVELES[c.nivel].toLowerCase()})` : ""}`;
    });
    lineas.push(
      `ALUMNO ABIERTO: ${codigo}, ${nombreDePila(abierto.nombre)}`,
      `SU REPERTORIO, EN ORDEN: ${repertorio.join("; ") || "vacío"}`,
      `CANCIONES QUE PIDIÓ: ${abierto.pedidos.map((p) => p.titulo).join("; ") || "ninguna"}`
    );
  } else {
    lineas.push("ALUMNO ABIERTO: ninguno");
  }
  lineas.push(`ALUMNOS: ${lista.join("; ") || "ninguno todavía"}`);
  return { texto: lineas.join("\n"), tablas };
}

// ---------- Fichas en texto, para contestar preguntas ----------

function describirNumeros(v) {
  const dudosos = v.vistos.filter((x) => x.estado === "proceso" || x.nota);
  const cuales = v.completo ? "todo" : v.faltan.length <= 3 ? `todo menos ${enumerar(v.faltan)}` : v.vistos.map((x) => x.n).join(", ");
  const aclaraciones = dudosos.map((x) => `el ${x.n} ${[x.estado === "proceso" && "todavía no sale", x.nota].filter(Boolean).join(", ")}`);
  return cuales + (aclaraciones.length > 0 ? ` (${aclaraciones.join("; ")})` : "");
}

function describirModulo(v, aclaracion) {
  const numeros = v.grupos && !v.completo
    ? v.grupos.map((g) => `${g.grupo.nombre}: ${describirNumeros(g)}`).join(" / ")
    : describirNumeros(v);
  return `${nombreModuloConNumero(v.mod)}: ${numeros}${aclaracion ? ` (${aclaracion})` : ""}`;
}

/** "2024-03" -> "hace 2 años y 9 meses". Vacío si no hay mes y año. */
function haceCuanto(fecha) {
  const m = String(fecha).match(/^(\d{4})-(\d{2})$/);
  if (!m) return "";
  const [anio, mes] = hoyLocal().split("-").map(Number);
  const meses = (anio - Number(m[1])) * 12 + mes - Number(m[2]);
  if (meses < 1) return meses === 0 ? "este mes" : "";
  const partes = [[Math.floor(meses / 12), "año", "años"], [meses % 12, "mes", "meses"]];
  return `hace ${partes.filter(([n]) => n > 0).map(([n, uno, varios]) => `${n} ${n === 1 ? uno : varios}`).join(" y ")}`;
}

function nombreDeDuracion(texto) {
  const min = minutosDe(texto);
  if (!min) return texto;
  return { 30: "media hora (30 minutos)", 60: "1 hora", 90: "1 hora y media" }[min] || `${min} minutos`;
}

/** Junta alumnos según una clave: { "Flaca": [alumno, alumno] }, en el orden en que aparecen. */
function agrupar(alumnos, clavesDe) {
  const grupos = new Map();
  for (const a of alumnos) {
    for (const [clave, titulo = clave] of clavesDe(a)) {
      if (!grupos.has(clave)) grupos.set(clave, { titulo, quienes: [] });
      if (!grupos.get(clave).quienes.includes(a)) grupos.get(clave).quienes.push(a);
    }
  }
  return [...grupos.values()];
}

/** Toda la app en texto, con los totales ya contados: la IA cuenta mal. */
export function describirFichas({ estado, alumnoActivoId }) {
  const nombre = (a) => `${nombreDePila(a.nombre)} (${nombreDiaPorId(a.dia).toLowerCase()})`;
  const codigo = (a) => `a${estado.alumnos.indexOf(a) + 1}`;
  const activos = estado.alumnos.filter((a) => !a.archivado);
  const archivados = estado.alumnos.filter((a) => a.archivado);
  const abierto = estado.alumnos.find((a) => a.id === alumnoActivoId);
  const contar = (titulo, lista, comoSeLlama = nombre) =>
    `${titulo}: ${lista.length}${lista.length > 0 ? ` (${lista.map(comoSeLlama).join(", ")})` : ""}`;
  const contarGrupos = (grupos) => grupos.map((g) => contar(g.titulo, g.quienes));

  const vistos = new Map(estado.alumnos.map((a) => {
    const marcas = marcasDeAlumno(estado.marcas, a.id);
    return [a, {
      modulos: [...modulosById.values()].map((m) => vistoDelModulo(m, marcas)).filter(Boolean),
      extras: [...marcas.values()].filter((m) => m.ref.startsWith("extra-"))
    }];
  }));
  const conFecha = activos.filter((a) => /^\d{4}/.test(a.datos.primeraClase)).sort((x, y) => x.datos.primeraClase.localeCompare(y.datos.primeraClase));

  const conEdad = activos.filter((a) => edadDe(a.datos) !== null).sort((x, y) => edadDe(x.datos) - edadDe(y.datos));
  const tocaOtro = (a) => a.datos.otrosInstrumentos && a.datos.otrosInstrumentos !== "Ninguno";

  const totales = [
    `Alumnos: ${activos.length} (${activos.filter((a) => a.dia !== ESPORADICO).length} fijos y ${activos.filter((a) => a.dia === ESPORADICO).length} esporádicos)`,
    ...TODOS_LOS_DIAS.map((d) => contar(d.nombre, activos.filter((a) => a.dia === d.id).sort((x, y) => x.orden - y.orden), (a) => nombreDePila(a.nombre))),
    ...contarGrupos(agrupar(activos.filter((a) => a.datos.duracion), (a) => [[`Clase de ${nombreDeDuracion(a.datos.duracion)}`]])),
    contar("Falta anotar la duración de la clase", activos.filter((a) => !a.datos.duracion)),
    contar("Edades, del más chico al más grande", conEdad, (a) => `${nombre(a)} ${textoEdad(a.datos)}`),
    contar("Falta anotar la edad", activos.filter((a) => edadDe(a.datos) === null)),
    contar("Tocan otro instrumento", activos.filter(tocaOtro), (a) => `${nombre(a)} ${a.datos.otrosInstrumentos}`),
    contar("No tocan otro instrumento", activos.filter((a) => a.datos.otrosInstrumentos === "Ninguno")),
    contar("Falta anotar si tocan otro instrumento", activos.filter((a) => !a.datos.otrosInstrumentos)),
    contar("Tienen batería", activos.filter((a) => a.datos.bateria === "si")),
    contar("No tienen batería", activos.filter((a) => a.datos.bateria === "no")),
    contar("Falta anotar si tienen batería", activos.filter((a) => !a.datos.bateria)),
    contar("Cuándo arrancaron, del que más hace al más nuevo", conFecha, (a) => `${nombre(a)} ${formatearFecha(a.datos.primeraClase, true)}`),
    contar("Falta anotar cuándo arrancaron", activos.filter((a) => !a.datos.primeraClase)),
    contar("Cantidad de canciones de cada uno, de más a menos", [...activos].sort((x, y) => y.repertorio.length - x.repertorio.length), (a) => `${nombre(a)} ${a.repertorio.length}`),
    contar("Con la ficha de Datos completa", activos.filter((a) => datosQueFaltan(a).length === 0)),
    contar("Con datos sin anotar", activos.filter((a) => datosQueFaltan(a).length > 0), (a) => `${nombre(a)} falta ${nombrarLoQueFalta(a)}`),
    contar("Archivados", archivados)
  ];

  const ficha = (a) => {
    const { modulos, extras } = vistos.get(a);
    const { primeraClase, duracion, bateria, bateriaDetalle, cumpleanos, otrosInstrumentos, nivelInicial } = a.datos;
    const falta = "falta anotarlo";
    return [
      `## ${nombre(a)}${a.archivado ? ", archivado" : ""}`,
      `Nombre completo: {nombre:${codigo(a)}} · Edad: ${textoEdad(a.datos) || falta} · Cumpleaños: ${cumpleanos ? `{cumple:${codigo(a)}}` : falta}`,
      `Primera clase: ${[formatearFecha(primeraClase, true), haceCuanto(primeraClase)].filter(Boolean).join(", ") || falta} · ` +
        `Duración de la clase: ${duracion ? nombreDeDuracion(duracion) : falta} · ` +
        `Batería en casa: ${{ si: "sí", no: "no" }[bateria] || falta}${bateriaDetalle ? ` (${bateriaDetalle})` : ""} · ` +
        `Otros instrumentos: ${otrosInstrumentos || falta} · Con qué nivel llegó: ${nivelInicial || falta}`,
      `Repertorio en orden, ${a.repertorio.length} canciones: ${a.repertorio.map((c, i) =>
        `${i + 1}. ${[c.titulo + (c.artista ? ` de ${c.artista}` : ""), NIVELES[c.nivel].toLowerCase(), detalleCancion(c, true)].filter(Boolean).join(", ")}`).join("; ") || "ninguna"}`,
      `Canciones que pidió: ${a.pedidos.map((p) => p.titulo).join("; ") || "ninguna"}`,
      `Del Método: ${modulos.map((v) => describirModulo(v, a.aclaraciones[v.mod.id] || v.nota)).join("; ") || "nada anotado"}`,
      extras.length > 0 && `Fuera del Método: ${extras.map((m) => `${m.titulo}${m.estado === "proceso" ? ", todavía no sale" : ""}${m.nota ? ` (${m.nota})` : ""}`).join("; ")}`,
      a.notas.length > 0 && `Para tener en cuenta: ${a.notas.map((n) => n.texto).join("; ")}`
    ].filter(Boolean).join("\n");
  };

  return [
    `HOY: ${nombreDiaPorId(diaDeHoy()).toLowerCase()} ${hoyLocal()}`,
    `ALUMNO ABIERTO: ${abierto ? nombre(abierto) : "ninguno"}`,
    "",
    "TOTALES",
    ...totales,
    "",
    "QUIÉN TOCA CADA CANCIÓN",
    ...contarGrupos(agrupar(activos, (a) => a.repertorio.map((c) => [normalizarTexto(c.titulo), c.titulo]))),
    "",
    "CANCIONES PEDIDAS",
    ...contarGrupos(agrupar(activos, (a) => a.pedidos.map((p) => [normalizarTexto(p.titulo), p.titulo]))),
    "",
    "QUIÉN VIO ALGO DE CADA MÓDULO DEL MÉTODO (los que no están acá, no los vio nadie)",
    ...contarGrupos(agrupar(activos, (a) => vistos.get(a).modulos.map((v) => [nombreModuloConNumero(v.mod)]))),
    "",
    "FICHAS",
    ...[...activos, ...archivados].map(ficha)
  ].join("\n");
}

/** Lista de cumpleaños armada acá, para no mandarlos: los de un mes, o todos empezando por el que viene. */
function listarCumpleanos(alumnos, mes) {
  const activos = alumnos.filter((a) => !a.archivado);
  const [, mesHoy, diaHoy] = hoyLocal().split("-").map(Number);
  const falta = ({ fecha }) => (fecha.mes * 100 + fecha.dia - (mesHoy * 100 + diaHoy) + 1300) % 1300;
  const conFecha = activos.map((a) => ({ a, fecha: leerCumpleanos(a.datos.cumpleanos) })).filter((x) => x.fecha && (!mes || x.fecha.mes === mes))
    .sort((x, y) => (mes ? x.fecha.dia - y.fecha.dia : falta(x) - falta(y)));
  const sinFecha = activos.filter((a) => !leerCumpleanos(a.datos.cumpleanos)).map((a) => a.nombre);
  return [
    ...conFecha.map(({ a, fecha }) => `${a.nombre}: ${fecha.dia} de ${nombreDeMes(fecha.mes)}`),
    conFecha.length === 0 && (mes ? `No hay ninguno anotado en ${nombreDeMes(mes)}.` : "No hay ningún cumpleaños anotado."),
    sinFecha.length > 0 && `Falta anotar el de ${enumerar(sinFecha)}.`
  ].filter(Boolean).join("\n");
}

/** Pone los apellidos y cumpleaños donde la IA dejó la marca. */
export function completarMarcas(texto, alumnos) {
  return texto.replace(/`?\{+\s*(cumples|cumple|nombre)\s*(?::\s*(a?)(\d+))?\s*\}+`?/gi, (_, que, _a, numero) => {
    if (que.toLowerCase() === "cumples") return listarCumpleanos(alumnos, Number(numero) || 0);
    const a = alumnos[Number(numero) - 1];
    if (!a) return "(no lo encontré)";
    return que.toLowerCase() === "nombre" ? a.nombre : a.datos.cumpleanos || "(falta anotarlo)";
  });
}

// ---------- Consultas ----------

async function pedir(apiKey, cuerpo, limiteMs) {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), limiteMs);
  try {
    const resp = await fetch(`${GEMINI_API_BASE}/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey.trim())}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
      signal: control.signal
    });
    // El límite de tiempo también cubre la descarga de la respuesta
    return { status: resp.status, ok: resp.ok, datos: await resp.json().catch(() => null) };
  } catch (err) {
    return { status: 0, ok: false, demoro: err?.name === "AbortError" };
  } finally {
    clearTimeout(reloj);
  }
}

const claveRechazada = ({ status, datos }) =>
  status === 401 || status === 403 || (status === 400 && /api.?key/i.test(datos?.error?.message || ""));

function explicarError(resp) {
  const { status, demoro, datos } = resp;
  if (demoro) return "Google tardó demasiado en contestar. Probá de nuevo.";
  if (status === 0) return "No hay conexión a internet.";
  if (status === 429) return "Se llegó al límite gratis de Google por ahora. Esperá un minuto; si sigue igual, vuelve mañana.";
  if (status === 404) return `Google ya no tiene el modelo "${GEMINI_MODEL}". Avisale a Claude para cambiarlo.`;
  if (claveRechazada(resp)) return "Google no aceptó la clave. Revisala en Ajustes.";
  if (status === 400) return `Google no aceptó el pedido. Pasale este mensaje a Claude: ${datos?.error?.message || "error 400"}`;
  return `Google está con problemas (error ${status}). Probá de nuevo en un rato.`;
}

/** Hace la consulta y reintenta una vez si Google tuvo un problema. Devuelve { ok, texto } o { ok: false, error }. */
async function consultar(apiKey, instruccionesDeUso, turnos, generationConfig = {}) {
  const cuerpo = {
    systemInstruction: { parts: [{ text: instruccionesDeUso }] },
    contents: turnos.flatMap((t) => [
      { role: "user", parts: [{ text: t.profesor }] },
      ...(t.ia ? [{ role: "model", parts: [{ text: t.ia }] }] : [])
    ]),
    generationConfig
  };

  let resp = await pedir(apiKey, cuerpo, 30000);
  if (resp.status === 500 || resp.status === 503) {
    await new Promise((r) => setTimeout(r, 2000));
    resp = await pedir(apiKey, cuerpo, 30000);
  }
  if (resp.status === 400 && generationConfig.responseSchema && !claveRechazada(resp)) {
    // Si Google rechaza el formato pedido, los ejemplos de las instrucciones alcanzan para que conteste bien
    cuerpo.generationConfig = { ...generationConfig, responseSchema: undefined };
    resp = await pedir(apiKey, cuerpo, 30000);
  }
  if (!resp.ok) return { ok: false, error: explicarError(resp) };
  const partes = resp.datos?.candidates?.[0]?.content?.parts || [];
  return { ok: true, texto: partes.filter((p) => !p.thought).map((p) => p.text || "").join("").trim() };
}

/**
 * charla: [{ profesor, ia }] con las idas y vueltas anteriores de este mismo dictado (dudas o correcciones).
 * Devuelve { ok, acciones, pregunta, duda, tablas, crudo } o { ok: false, error }.
 */
export async function interpretar({ apiKey, texto, charla = [], estado, alumnoActivoId }) {
  if (!apiKey?.trim()) return { ok: false, faltaClave: true, error: "Falta poner tu clave gratis de Google en Ajustes." };

  const contexto = construirContexto({ estado, alumnoActivoId });
  const turnos = [...charla, { profesor: texto }].map((t, i) =>
    (i === 0 ? { ...t, profesor: `${contexto.texto}\n\nIMANOL DICE:\n${t.profesor}` } : t));
  const resp = await consultar(apiKey, obtenerInstrucciones(), turnos, {
    responseMimeType: "application/json",
    responseSchema: GEMINI_RESPONSE_SCHEMA
  });
  if (!resp.ok) return resp;

  try {
    const { acciones, pregunta, duda } = JSON.parse(resp.texto);
    if (!Array.isArray(acciones)) throw new Error("sin acciones");
    // Si hay algo para anotar, eso manda: se muestra antes de guardar y no se pierde nada
    return { ok: true, acciones, pregunta: pregunta === true && acciones.length === 0, duda: duda || "", tablas: contexto.tablas, crudo: resp.texto };
  } catch {
    return { ok: false, error: "No pude entender eso. Probá decirlo de otra forma." };
  }
}

/** previas: [{ profesor, ia }] con las preguntas anteriores, para entender "¿y los martes?". */
export async function responder({ apiKey, pregunta, previas = [], estado, alumnoActivoId }) {
  const instruccionesDeUso = construirPromptPreguntas(generarResumenParaIA(), describirFichas({ estado, alumnoActivoId }));
  const resp = await consultar(apiKey, instruccionesDeUso, [...previas, { profesor: pregunta }]);
  if (!resp.ok) return resp;
  const crudo = resp.texto.replaceAll("**", "");
  // `crudo` es lo que se vuelve a mandar si sigue preguntando: con las marcas, sin los datos ya puestos
  return crudo ? { ok: true, crudo, respuesta: completarMarcas(crudo, estado.alumnos) } : { ok: false, error: "No pude contestar eso. Probá preguntarlo de otra forma." };
}

/** Una sola llamada mínima, para el botón "Probar" de Ajustes. */
export async function probarConexion(apiKey) {
  if (!apiKey?.trim()) return { ok: false, mensaje: "Pegá primero la clave." };
  const resp = await pedir(apiKey, { contents: [{ role: "user", parts: [{ text: "Respondé: OK" }] }] }, 15000);
  return resp.ok ? { ok: true, mensaje: "Funciona. Ya podés dictar." } : { ok: false, mensaje: explicarError(resp) };
}
