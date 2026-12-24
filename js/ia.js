// Conexión con Gemini: manda lo dictado y devuelve acciones. No guarda nada.
// De los alumnos solo sale el nombre de pila (y, del que está abierto, los títulos de sus canciones).

import { CATALOGO_SEMILLA } from "../data/catalogo-canciones.js";
import { GEMINI_API_BASE, GEMINI_MODEL, GEMINI_RESPONSE_SCHEMA, construirSystemPrompt } from "../data/reglas-ia.js";
import { NIVELES, nombreDePila } from "./ficha.js";
import { generarResumenParaIA } from "./metodo-helper.js";
import { hoyLocal, nombreDiaPorId } from "./utils.js";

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

/**
 * charla: [{ profesor, ia }] con las idas y vueltas anteriores de este mismo dictado (dudas o correcciones).
 * Devuelve { ok, acciones, duda, tablas, crudo } o { ok: false, error }.
 */
export async function interpretar({ apiKey, texto, charla = [], estado, alumnoActivoId }) {
  if (!apiKey?.trim()) return { ok: false, faltaClave: true, error: "Falta poner tu clave gratis de Google en Ajustes." };

  const contexto = construirContexto({ estado, alumnoActivoId });
  const turnos = [...charla, { profesor: texto }];
  const contents = turnos.flatMap((t, i) => [
    { role: "user", parts: [{ text: i === 0 ? `${contexto.texto}\n\nIMANOL DICE:\n${t.profesor}` : t.profesor }] },
    ...(t.ia ? [{ role: "model", parts: [{ text: t.ia }] }] : [])
  ]);
  const cuerpo = {
    systemInstruction: { parts: [{ text: obtenerInstrucciones() }] },
    contents,
    generationConfig: { responseMimeType: "application/json", responseSchema: GEMINI_RESPONSE_SCHEMA }
  };

  let resp = await pedir(apiKey, cuerpo, 30000);
  if (resp.status === 500 || resp.status === 503) {
    await new Promise((r) => setTimeout(r, 2000));
    resp = await pedir(apiKey, cuerpo, 30000);
  }
  if (resp.status === 400 && !claveRechazada(resp)) {
    // Si Google rechaza el formato pedido, los ejemplos de las instrucciones alcanzan para que conteste bien
    delete cuerpo.generationConfig.responseSchema;
    resp = await pedir(apiKey, cuerpo, 30000);
  }
  if (!resp.ok) return { ok: false, error: explicarError(resp) };

  try {
    const crudo = resp.datos.candidates[0].content.parts.filter((p) => !p.thought).map((p) => p.text || "").join("");
    const { acciones, duda } = JSON.parse(crudo);
    if (!Array.isArray(acciones)) throw new Error("sin acciones");
    return { ok: true, acciones, duda: duda || "", tablas: contexto.tablas, crudo };
  } catch {
    return { ok: false, error: "No pude entender eso. Probá decirlo de otra forma." };
  }
}

/** Una sola llamada mínima, para el botón "Probar" de Ajustes. */
export async function probarConexion(apiKey) {
  if (!apiKey?.trim()) return { ok: false, mensaje: "Pegá primero la clave." };
  const resp = await pedir(apiKey, { contents: [{ role: "user", parts: [{ text: "Respondé: OK" }] }] }, 15000);
  return resp.ok ? { ok: true, mensaje: "Funciona. Ya podés dictar." } : { ok: false, mensaje: explicarError(resp) };
}
