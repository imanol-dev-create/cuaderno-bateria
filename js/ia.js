// Conexión con Gemini. No guarda nada: devuelve lo que entendió y la pantalla decide.

import {
  construirPromptCanciones, construirPromptDatos, construirPromptPreguntas,
  FORMATO_CANCIONES, FORMATO_DATOS, GEMINI_API_BASE, LIVIANO, MODELOS
} from "../data/reglas-ia.js";
import {
  cancionesConocidas, datosQueFaltan, deLaUltimaALaPrimera, detalleCancion, edadDe, faltaTipoDeBateria, marcasDeAlumno, NIVELES, nombrarLoQueFalta, OPCIONES, textoBateria, textoEdad
} from "./ficha.js";
import { bloqueDeModulo, enTramos, generarResumenParaIA, modulosById, nombreModuloConNumero, ultimoGrupo, vistoDelModulo } from "./metodo-helper.js";
import {
  diaDeHoy, enumerar, ESPORADICO, formatearFecha, hoyLocal, leerCumpleanos, minutosDe,
  nombreDeMes, nombreDiaPorId, normalizarTexto, TODOS_LOS_DIAS
} from "./utils.js";

// ---------- Fichas en texto, para contestar preguntas ----------

function describirNumeros(v, conTramos) {
  const dudosos = v.vistos.filter((x) => x.estado === "proceso" || x.nota);
  const cuales = v.completo ? "todo" : v.faltan.length <= 3 && v.vistos.length > v.faltan.length ? `todo menos ${enumerar(v.faltan)}` : (conTramos ? enTramos(v.vistos) : v.vistos).map((x) => x.n).join(", ");
  const aclaraciones = dudosos.map((x) => `el ${x.n} ${[x.estado === "proceso" && "todavía no sale", x.nota].filter(Boolean).join(", ")}`);
  return cuales + (aclaraciones.length > 0 ? ` (${aclaraciones.join("; ")})` : "");
}

function describirModulo(v, aclaracion) {
  const numeros = v.grupos && !v.completo
    ? v.grupos.map((g) => `${v.mod.unidadGrupo === "módulo" ? `módulo ${g.grupo.n}, ` : ""}${g.grupo.nombre}: ${describirNumeros(g, v.mod.unidadGrupo === "ostinato")}`).join(" / ")
    : describirNumeros(v);
  return `${nombreModuloConNumero(v.mod)}: ${numeros}${aclaracion ? ` (${aclaracion})` : ""}`;
}

/** "2024-03" -> "hace 2 años y 9 meses". Vacío si no hay mes y año. */
function haceCuanto(fecha) {
  const m = String(fecha).match(/^(\d{4})-(\d{2})(?:-\d{2})?$/);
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

/**
 * Lo que va en cada bloque de un panorama, ya buscado: la IA deduce mal cuáles son las últimas canciones o hasta dónde llegó.
 * Ella solo lo ordena y decide, leyendo las aclaraciones, qué canciones quedaron sin cerrar.
 */
function describirPanorama(a, modulos, extras) {
  const cancion = (c) => `${c.titulo} (${[NIVELES[c.nivel].toLowerCase(), c.nota].filter(Boolean).join("; ") || "no dice cómo sale"})`;
  const canciones = deLaUltimaALaPrimera(a.repertorio).map((x) => x.cancion);
  const anteriores = canciones.slice(3).filter((c) => c.nota || c.nivel === 1 || c.nivel === 2);

  const enGrupo = (mod, g) => (g ? normalizarTexto(g.nombre).startsWith(mod.unidadGrupo) ? g.nombre : `${mod.unidadGrupo} ${g.n}, ${g.nombre}` : "");
  const numero = (x) => `el ${x.n}${x.nombre ? ` (${x.nombre})` : ""}`;
  const hastaDonde = (v, conNumero) => {
    const g = v.grupos && ultimoGrupo(v.grupos);
    const conSuNumero = conNumero && (!g || v.mod.unidadGrupo === "módulo");
    return [nombreModuloConNumero(v.mod), enGrupo(v.mod, g?.grupo), conSuNumero && numero((g || v).vistos.at(-1))].filter(Boolean).join(", ");
  };
  const peros = (v) => v.vistos.filter((x) => x.estado === "proceso" || x.nota).map((x) => ({
    noSale: x.estado === "proceso",
    texto: [nombreModuloConNumero(v.mod), enGrupo(v.mod, v.mod.grupos?.find((g) => g.n === x.grupo)), numero(x)].filter(Boolean).join(", ") + (x.nota ? `: ${x.nota}` : "")
  }));

  const linea = (titulo, suyos, propios, { soloElUltimo = false, siNoHay = "nada anotado" } = {}) => {
    if (suyos.length + propios.length === 0) return siNoHay && `- ${titulo}: ${siNoHay}`;
    const detalles = [...suyos.flatMap(peros), ...propios.map((m) => ({ noSale: m.estado === "proceso", texto: `${m.titulo}${m.nota ? `: ${m.nota}` : ""}`, propio: true }))];
    const noSalen = detalles.filter((d) => d.noSale);
    const aclarados = [
      ...suyos.filter((v) => a.aclaraciones[v.mod.id] || v.nota).map((v) => `${nombreModuloConNumero(v.mod)}: ${a.aclaraciones[v.mod.id] || v.nota}`),
      ...detalles.filter((d) => !d.noSale && !d.propio).map((d) => d.texto)
    ];
    const llego = (soloElUltimo ? suyos.slice(-1) : suyos).map((v) => hastaDonde(v, !soloElUltimo)).join("; ");
    const fuera = detalles.filter((d) => d.propio).map((d) => d.texto).join("; ");
    return `- ${titulo}: ` + [
      llego && `llegó hasta ${llego}`,
      fuera && `fuera del Método: ${fuera}`,
      `hay que reforzar: ${noSalen.map((d) => d.texto).join("; ") || "nada, salen todos"}`,
      aclarados.length > 0 && `aclaraciones: ${aclarados.join("; ")}`
    ].filter(Boolean).join(". ");
  };

  const del = (bloque) => modulos.filter((v) => bloqueDeModulo(v.mod) === bloque);
  const propios = (bloque) => extras.filter((m) => m.bloque === bloque);
  const esDeBombo = (v) => v.mod.id.startsWith("tecnica-bombo");
  return [
    "PANORAMA",
    `- Repertorio, las últimas (1 es la última que vieron): ${canciones.slice(0, 3).map((c, i) => `${i + 1}. ${cancion(c)}`).join(" / ") || "ninguna canción anotada"}`,
    anteriores.length > 0 && `- Repertorio, anteriores que pueden estar sin cerrar: ${anteriores.map(cancion).join(" / ")}`,
    linea("Ritmos", del("ritmos"), propios("ritmos"), { soloElUltimo: true }),
    linea("Breaks", del("breaks"), propios("breaks")),
    linea("Estilos", del("estilos"), propios("estilos"), { siNoHay: "" }),
    linea("Técnica, palillos", del("tecnica").filter((v) => !esDeBombo(v)), propios("tecnica"), { siNoHay: "nada todavía" }),
    linea("Técnica, bombo", del("tecnica").filter(esDeBombo), [], { siNoHay: "nada todavía" })
  ].filter(Boolean);
}

/**
 * Toda la app en texto, con los totales ya contados: la IA cuenta mal.
 * soloDe: [alumno], cuando se sabe de quién habla la pregunta. Van esas fichas nomás: con todas llenas es muchísimo texto.
 */
export function describirFichas({ estado, alumnoActivoId, soloDe = null }) {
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
    ...OPCIONES.nivelInicial.map((nivel) => contar(`Llegaron con nivel "${nivel}"`, activos.filter((a) => a.datos.nivelInicial === nivel))),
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
      `Repertorio, ${a.repertorio.length} canciones (1 es la última que vieron): ${deLaUltimaALaPrimera(a.repertorio).map(({ cancion: c, numero }) =>
        `${numero}. ${[c.titulo + (c.artista ? ` de ${c.artista}` : ""), NIVELES[c.nivel].toLowerCase(), detalleCancion(c, true)].filter(Boolean).join(", ")}`).join("; ") || "ninguna"}`,
      `Canciones que pidió: ${a.pedidos.map((p) => p.titulo).join("; ") || "ninguna"}`,
      `Del Método: ${modulos.map((v) => describirModulo(v, a.aclaraciones[v.mod.id] || v.nota)).join("; ") || "nada anotado"}`,
      extras.length > 0 && `Fuera del Método: ${extras.map((m) => `${m.titulo}${m.estado === "proceso" ? ", todavía no sale" : ""}${m.nota ? ` (${m.nota})` : ""}`).join("; ")}`,
      a.notas.length > 0 && `Para tener en cuenta: ${a.notas.map((n) => n.texto).join("; ")}`,
      ...describirPanorama(a, modulos, extras)
    ].filter(Boolean).join("\n");
  };

  const cabeza = [
    `HOY: ${nombreDiaPorId(diaDeHoy()).toLowerCase()} ${hoyLocal()}`,
    contar("ALUMNOS DE HOY, en orden", activos.filter((a) => a.dia === diaDeHoy()).sort((x, y) => x.orden - y.orden), (a) => a.nombre),
    `ALUMNO ABIERTO: ${abierto ? nombre(abierto) : "ninguno"}`,
    ""
  ];
  if (soloDe) return [...cabeza, "FICHAS (solo las que hacen falta para esta pregunta)", ...soloDe.map(ficha)].join("\n");

  return [
    ...cabeza,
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
  if (status === 404) return "Google cambió el modelo que usa la app. Avisale a Claude para actualizarlo.";
  if (claveRechazada(resp)) return "Google no aceptó la clave. Revisala en Ajustes.";
  if (status === 400) return `Google no aceptó el pedido. Pasale este mensaje a Claude: ${datos?.error?.message || "error 400"}`;
  return `Google está con problemas (error ${status}). Probá de nuevo en un rato.`;
}

/**
 * Le pregunta al primer modelo y, si no puede contestar (sin cupo, saturado, lento), al siguiente.
 * Devuelve { ok, texto } o { ok: false, error }.
 */
async function consultar(apiKey, instruccionesDeUso, turnos, formato = {}, modelos = MODELOS) {
  if (!apiKey?.trim()) return { ok: false, faltaClave: true, error: "Falta poner tu clave gratis de Google en Ajustes." };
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

/** Para las tareas que devuelven campos: { ok, datos } o { ok: false, error, faltaClave }. */
async function pedirCampos(apiKey, instruccionesDeUso, dicho, responseSchema) {
  const resp = await consultar(apiKey, instruccionesDeUso, [{ profesor: dicho }], { responseMimeType: "application/json", responseSchema });
  if (!resp.ok) return resp;
  try {
    return { ok: true, datos: JSON.parse(resp.texto) };
  } catch {
    return { ok: false, error: "No pude entender eso. Probá decirlo de otra forma." };
  }
}

/** Separa y escribe bien las canciones dictadas. Devuelve { ok, canciones: [{ titulo, artista }] }. */
export async function separarCanciones({ apiKey, dicho, alumnos }) {
  const conocidas = cancionesConocidas(alumnos).map((c) => `${c.titulo}${c.artista ? `, de ${c.artista}` : ""}`).join("\n");
  const resp = await pedirCampos(apiKey, construirPromptCanciones(conocidas), dicho, FORMATO_CANCIONES);
  if (!resp.ok) return resp;
  const canciones = (resp.datos?.canciones || []).filter((c) => String(c?.titulo || "").trim());
  return canciones.length > 0 ? { ok: true, canciones } : { ok: false, error: "No encontré ninguna canción en eso." };
}

/** Pasa a los casilleros de Datos lo que se contó todo junto. Devuelve { ok, datos }. */
export function leerDatos({ apiKey, dicho }) {
  return pedirCampos(apiKey, construirPromptDatos(hoyLocal()), dicho, FORMATO_DATOS);
}

/** previas: [{ profesor, ia }] con las preguntas anteriores, para entender "¿y los martes?". */
export async function responder({ apiKey, pregunta, previas = [], estado, alumnoActivoId, soloDe }) {
  const instruccionesDeUso = construirPromptPreguntas(generarResumenParaIA(), describirFichas({ estado, alumnoActivoId, soloDe }));
  const resp = await consultar(apiKey, instruccionesDeUso, [...previas, { profesor: pregunta }]);
  if (!resp.ok) return resp;
  return resp.texto ? { ok: true, respuesta: resp.texto } : { ok: false, error: "No pude contestar eso. Probá preguntarlo de otra forma." };
}

/** Una sola llamada mínima, para el botón "Probar" de Ajustes. */
export async function probarConexion(apiKey) {
  if (!apiKey?.trim()) return { ok: false, mensaje: "Pegá primero la clave." };
  const resp = await pedir(apiKey, LIVIANO.id, { contents: [{ role: "user", parts: [{ text: "Respondé: OK" }] }] }, 15000);
  return resp.ok ? { ok: true, mensaje: "Funciona. Ya podés dictar." } : { ok: false, mensaje: explicarError(resp) };
}
