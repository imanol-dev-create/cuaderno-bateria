// Conexión con Gemini. No guarda nada. Son dos consultas distintas:
// - `interpretar` pasa lo dictado a acciones.
// - `responder` contesta preguntas con todo lo que dicen las fichas.

import { CATALOGO_SEMILLA } from "../data/catalogo-canciones.js";
import {
  construirPromptPreguntas, construirSystemPrompt, GEMINI_API_BASE, GEMINI_RESPONSE_SCHEMA, MODELOS_PARA_ANOTAR, MODELOS_PARA_CONTESTAR
} from "../data/reglas-ia.js";
import {
  datosQueFaltan, detalleCancion, edadDe, faltaTipoDeBateria, marcasDeAlumno, NIVELES, nombrarLoQueFalta, textoBateria, textoEdad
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
    return `a${i + 1}: ${a.nombre} (${nombreDiaPorId(a.dia).toLowerCase()}${a.archivado ? ", archivado" : ""})`;
  });

  const lineas = [`HOY: ${hoyLocal()}`];
  const abierto = estado.alumnos.find((a) => a.id === alumnoActivoId);
  if (abierto) {
    const codigo = Object.keys(tablas.alumnos).find((k) => tablas.alumnos[k] === abierto.id);
    const repertorio = abierto.repertorio.map((c, i) => {
      tablas.canciones[`c${i + 1}`] = c.id;
      return `c${i + 1}: ${[c.titulo, NIVELES[c.nivel].toLowerCase(), c.nota].filter(Boolean).join(", ")}`;
    });
    lineas.push(
      `ALUMNO ABIERTO: ${codigo}, ${abierto.nombre}`,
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
  const nombre = (a) => `${a.nombre} (${nombreDiaPorId(a.dia).toLowerCase()})`;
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

  // Los cumpleaños, empezando por el que viene
  const [anioHoy, mesHoy, diaHoy] = hoyLocal().split("-").map(Number);
  const conCumple = activos.map((a) => ({ a, cumple: leerCumpleanos(a.datos.cumpleanos) })).filter((x) => x.cumple).map(({ a, cumple }) => {
    const yaPaso = cumple.mes * 100 + cumple.dia < mesHoy * 100 + diaHoy;
    const cumplira = cumple.anio ? `, cumple ${anioHoy + (yaPaso ? 1 : 0) - cumple.anio}` : "";
    return { mes: cumple.mes, orden: cumple.mes * 100 + cumple.dia + (yaPaso ? 1300 : 0), texto: `${nombre(a)} el ${cumple.dia} de ${nombreDeMes(cumple.mes)}${cumplira}` };
  }).sort((x, y) => x.orden - y.orden);
  const meses = [...new Set(conCumple.map((x) => x.mes))];

  const totales = [
    `Alumnos: ${activos.length} (${activos.filter((a) => a.dia !== ESPORADICO).length} fijos y ${activos.filter((a) => a.dia === ESPORADICO).length} esporádicos)`,
    ...TODOS_LOS_DIAS.map((d) => contar(d.nombre, activos.filter((a) => a.dia === d.id).sort((x, y) => x.orden - y.orden), (a) => a.nombre)),
    ...contarGrupos(agrupar(activos.filter((a) => a.datos.duracion), (a) => [[`Clase de ${nombreDeDuracion(a.datos.duracion)}`]])),
    contar("Falta anotar la duración de la clase", activos.filter((a) => !a.datos.duracion)),
    contar("Edades, del más chico al más grande", conEdad, (a) => `${nombre(a)} ${textoEdad(a.datos)}`),
    contar("Falta anotar la edad", activos.filter((a) => edadDe(a.datos) === null)),
    contar("Próximos cumpleaños, en orden", conCumple, (x) => x.texto),
    ...meses.map((mes) => contar(`Cumplen en ${nombreDeMes(mes)}`, conCumple.filter((x) => x.mes === mes), (x) => x.texto)),
    contar("Falta anotar el cumpleaños", activos.filter((a) => !leerCumpleanos(a.datos.cumpleanos))),
    contar("Tocan otro instrumento", activos.filter(tocaOtro), (a) => `${nombre(a)} ${a.datos.otrosInstrumentos}`),
    contar("No tocan otro instrumento", activos.filter((a) => a.datos.otrosInstrumentos === "Ninguno")),
    contar("Falta anotar si tocan otro instrumento", activos.filter((a) => !a.datos.otrosInstrumentos)),
    contar("Tienen batería", activos.filter((a) => a.datos.bateria === "si")),
    ...["acústica", "electrónica"].map((tipo) => contar(`Tienen batería ${tipo}`, activos.filter((a) => a.datos.bateriaTipo.includes(tipo)))),
    contar("Tienen batería pero falta anotar si es acústica o electrónica", activos.filter((a) => faltaTipoDeBateria(a.datos))),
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
    const { primeraClase, duracion, cumpleanos, otrosInstrumentos, nivelInicial } = a.datos;
    const falta = "falta anotarlo";
    return [
      `## ${nombre(a)}${a.archivado ? ", archivado" : ""}`,
      `Edad: ${textoEdad(a.datos) || falta} · Cumpleaños: ${cumpleanos || falta}`,
      `Primera clase: ${[formatearFecha(primeraClase, true), haceCuanto(primeraClase)].filter(Boolean).join(", ") || falta} · ` +
        `Duración de la clase: ${duracion ? nombreDeDuracion(duracion) : falta} · ` +
        `Batería en casa: ${textoBateria(a.datos) || falta} · ` +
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

// ---------- Consultas ----------

async function pedir(apiKey, modelo, cuerpo, limiteMs) {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), limiteMs);
  try {
    const resp = await fetch(`${GEMINI_API_BASE}/${modelo}:generateContent?key=${encodeURIComponent(apiKey.trim())}`, {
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
  if (status === 404) return "Google cambió el modelo que usa el chat. Avisale a Claude para actualizarlo.";
  if (claveRechazada(resp)) return "Google no aceptó la clave. Revisala en Ajustes.";
  if (status === 400) return `Google no aceptó el pedido. Pasale este mensaje a Claude: ${datos?.error?.message || "error 400"}`;
  return `Google está con problemas (error ${status}). Probá de nuevo en un rato.`;
}

/**
 * Le pregunta al primer modelo y, si no puede contestar (sin cupo, saturado, lento), al siguiente.
 * Devuelve { ok, texto } o { ok: false, error }.
 */
async function consultar(apiKey, modelos, instruccionesDeUso, turnos, formato = {}) {
  const contents = turnos.flatMap((t) => [
    { role: "user", parts: [{ text: t.profesor }] },
    ...(t.ia ? [{ role: "model", parts: [{ text: t.ia }] }] : [])
  ]);
  const cuerpo = (generationConfig) => ({ systemInstruction: { parts: [{ text: instruccionesDeUso }] }, contents, generationConfig });
  const leer = (resp) => (resp.datos?.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("").trim();

  const ultimo = modelos.at(-1);
  let resp;
  for (const { id, piensa } of modelos) {
    const completo = cuerpo({ ...formato, thinkingConfig: { thinkingLevel: piensa } });
    resp = await pedir(apiKey, id, completo, id === ultimo.id ? 30000 : 12000);
    if (resp.ok && leer(resp)) return { ok: true, texto: leer(resp) };
    // Sin internet o con la clave mal no tiene sentido probar otro (un 403 puede ser solo de ese modelo)
    if ((resp.status === 0 && !resp.demoro) || (claveRechazada(resp) && resp.status !== 403)) break;
  }

  if (resp.status === 500 || resp.status === 503) {
    await new Promise((r) => setTimeout(r, 2000));
    resp = await pedir(apiKey, ultimo.id, cuerpo({ ...formato, thinkingConfig: { thinkingLevel: ultimo.piensa } }), 30000);
  } else if (resp.status === 400 && !claveRechazada(resp)) {
    // Si Google rechaza el formato pedido, los ejemplos de las instrucciones alcanzan para que conteste bien
    resp = await pedir(apiKey, ultimo.id, cuerpo({ responseMimeType: formato.responseMimeType }), 30000);
  }
  return resp.ok ? { ok: true, texto: leer(resp) } : { ok: false, error: explicarError(resp) };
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
  const resp = await consultar(apiKey, MODELOS_PARA_ANOTAR, obtenerInstrucciones(), turnos, {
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
  const resp = await consultar(apiKey, MODELOS_PARA_CONTESTAR, instruccionesDeUso, [...previas, { profesor: pregunta }]);
  if (!resp.ok) return resp;
  const respuesta = resp.texto.replaceAll("**", "");
  return respuesta ? { ok: true, respuesta } : { ok: false, error: "No pude contestar eso. Probá preguntarlo de otra forma." };
}

/** Una sola llamada mínima, para el botón "Probar" de Ajustes. */
export async function probarConexion(apiKey) {
  if (!apiKey?.trim()) return { ok: false, mensaje: "Pegá primero la clave." };
  const resp = await pedir(apiKey, MODELOS_PARA_CONTESTAR[0].id, { contents: [{ role: "user", parts: [{ text: "Respondé: OK" }] }] }, 15000);
  return resp.ok ? { ok: true, mensaje: "Funciona. Ya podés dictar." } : { ok: false, mensaje: explicarError(resp) };
}
