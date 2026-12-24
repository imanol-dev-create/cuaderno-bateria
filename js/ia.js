// Conexión con Gemini. No guarda nada. Son dos consultas distintas:
// - `interpretar` pasa lo dictado a acciones. De los alumnos salen el nombre de pila y el día, y las canciones del abierto.
// - `responder` contesta preguntas. Sale además lo que vio cada uno, pero nunca apellidos, cumpleaños ni notas.

import { CATALOGO_SEMILLA } from "../data/catalogo-canciones.js";
import {
  GEMINI_API_BASE, GEMINI_MODEL, GEMINI_RESPONSE_SCHEMA, construirPromptPreguntas, construirSystemPrompt
} from "../data/reglas-ia.js";
import { DATOS, detalleCancion, marcasDeAlumno, NIVELES, nombreDePila } from "./ficha.js";
import { generarResumenParaIA, modulosById, nombreModuloConNumero, vistoDelModulo } from "./metodo-helper.js";
import { diaDeHoy, enumerar, ESPORADICO, formatearFecha, hoyLocal, nombreDiaPorId, normalizarTexto, TODOS_LOS_DIAS } from "./utils.js";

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

/** Todo lo que se puede contestar sobre los alumnos, con los totales ya contados: la IA cuenta mal. */
export function describirFichas({ estado, alumnoActivoId }) {
  const nombre = (a) => `${nombreDePila(a.nombre)} (${nombreDiaPorId(a.dia).toLowerCase()})`;
  const activos = estado.alumnos.filter((a) => !a.archivado);
  const archivados = estado.alumnos.filter((a) => a.archivado);
  const contar = (titulo, lista, comoSeLlama = nombre) => `${titulo}: ${lista.length}${lista.length > 0 ? ` (${lista.map(comoSeLlama).join(", ")})` : ""}`;
  const abierto = estado.alumnos.find((a) => a.id === alumnoActivoId);

  const canciones = new Map();
  for (const a of activos) {
    for (const c of a.repertorio) {
      const clave = normalizarTexto(c.titulo);
      if (!canciones.has(clave)) canciones.set(clave, { titulo: c.titulo, quienes: [] });
      canciones.get(clave).quienes.push(a);
    }
  }

  const ficha = (a) => {
    const marcas = marcasDeAlumno(estado.marcas, a.id);
    const vistos = [...modulosById.values()].map((m) => vistoDelModulo(m, marcas)).filter(Boolean);
    const extras = [...marcas.values()].filter((m) => m.ref.startsWith("extra-"));
    const datos = DATOS.filter((d) => d.id !== "cumpleanos").map((d) => {
      const valor = d.id === "primeraClase" ? formatearFecha(a.datos[d.id], true) : a.datos[d.id];
      const detalle = d.id === "bateria" && a.datos.bateriaDetalle ? ` (${a.datos.bateriaDetalle})` : "";
      return `${d.nombre}: ${valor || "no está anotado"}${detalle}`;
    });
    return [
      `## ${nombre(a)}${a.archivado ? ", archivado" : ""}`,
      datos.join(" · "),
      `Repertorio en orden, ${a.repertorio.length} canciones: ${a.repertorio.map((c, i) =>
        `${i + 1}. ${[c.titulo, NIVELES[c.nivel].toLowerCase(), detalleCancion(c, true)].filter(Boolean).join(", ")}`).join("; ") || "ninguna"}`,
      `Canciones que pidió: ${a.pedidos.map((p) => p.titulo).join("; ") || "ninguna"}`,
      `Del Método: ${vistos.map((v) => describirModulo(v, a.aclaraciones[v.mod.id] || v.nota)).join("; ") || "nada anotado"}`,
      extras.length > 0 && `Fuera del Método: ${extras.map((m) => m.titulo + (m.nota ? ` (${m.nota})` : "")).join("; ")}`
    ].filter(Boolean).join("\n");
  };

  return [
    `HOY: ${nombreDiaPorId(diaDeHoy()).toLowerCase()} ${hoyLocal()}`,
    `ALUMNO ABIERTO: ${abierto ? nombre(abierto) : "ninguno"}`,
    "",
    "TOTALES",
    `Alumnos: ${activos.length} (${activos.filter((a) => a.dia !== ESPORADICO).length} fijos y ${activos.filter((a) => a.dia === ESPORADICO).length} esporádicos)`,
    ...TODOS_LOS_DIAS.map((d) => contar(d.nombre, activos.filter((a) => a.dia === d.id).sort((x, y) => x.orden - y.orden), (a) => nombreDePila(a.nombre))),
    contar("Tienen batería", activos.filter((a) => a.datos.bateria === "si")),
    contar("No tienen batería", activos.filter((a) => a.datos.bateria === "no")),
    contar("Sin anotar si tienen batería", activos.filter((a) => !a.datos.bateria)),
    contar("Archivados", archivados),
    "",
    `QUIÉN TOCA CADA CANCIÓN (${canciones.size} canciones distintas)`,
    ...[...canciones.values()].map((c) => contar(c.titulo, c.quienes)),
    "",
    "ALUMNO POR ALUMNO",
    ...[...activos, ...archivados].map(ficha)
  ].join("\n");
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
  const respuesta = resp.texto.replaceAll("**", "");
  return respuesta ? { ok: true, respuesta } : { ok: false, error: "No pude contestar eso. Probá preguntarlo de otra forma." };
}

/** Una sola llamada mínima, para el botón "Probar" de Ajustes. */
export async function probarConexion(apiKey) {
  if (!apiKey?.trim()) return { ok: false, mensaje: "Pegá primero la clave." };
  const resp = await pedir(apiKey, { contents: [{ role: "user", parts: [{ text: "Respondé: OK" }] }] }, 15000);
  return resp.ok ? { ok: true, mensaje: "Funciona. Ya podés dictar." } : { ok: false, mensaje: explicarError(resp) };
}
