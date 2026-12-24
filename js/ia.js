// Cliente de Gemini Flash-Lite con salida JSON estructurada, tablas de IDs cortos,
// timeout de 30s, reintento automático en 500/503 y prueba rápida de conexión.

import {
  GEMINI_API_BASE,
  GEMINI_MODEL,
  GEMINI_RESPONSE_SCHEMA,
  construirSystemPrompt
} from "../data/reglas-ia.js";
import { generarResumenParaIA, listarEnProceso } from "./metodo-helper.js";
import { calcularRepertorioAlumno } from "./acciones.js";
import { hoyLocal, nombreDiaPorId } from "./utils.js";

const TIMEOUT_MS = 30000;
let systemPromptCache = null;

function obtenerSystemPrompt() {
  if (!systemPromptCache) {
    systemPromptCache = construirSystemPrompt(generarResumenParaIA());
  }
  return systemPromptCache;
}

/**
 * Construye el contexto compacto + tablas de IDs cortos (a1, i1, c1, p1) para que Gemini
 * nunca invente UUIDs y js/acciones.js pueda validar todo contra estas tablas.
 */
export function construirContextoParaIA({ estado, alumnoActivoId, fechaHoy = hoyLocal(), historialChat = [] }) {
  const tablasCortas = { alumnos: {}, items: {}, canciones: {}, pedidos: {} };

  const listaAlumnos = estado.alumnos.map((a, idx) => {
    const sid = `a${idx + 1}`;
    tablasCortas.alumnos[sid] = a.id;
    return `${sid}: ${a.nombre} (${nombreDiaPorId(a.dia)}, ${a.estado})`;
  });

  const listaCanciones = estado.canciones.map((c, idx) => {
    const sid = `c${idx + 1}`;
    tablasCortas.canciones[sid] = c.id;
    const al = c.alias?.length ? ` [alias: ${c.alias.join(", ")}]` : "";
    return `${sid}: ${c.titulo}${c.artista ? ` — ${c.artista}` : ""}${al}`;
  });

  const listaPedidos = estado.pedidos.map((p, idx) => {
    const sid = `p${idx + 1}`;
    tablasCortas.pedidos[sid] = p.id;
    return `${sid}: "${p.cancion}" (${p.alumnoNombre || "General"}, ${p.fecha})`;
  });

  let seccionAlumno = "ALUMNO ABIERTO: ninguno.";
  if (alumnoActivoId) {
    const al = estado.alumnos.find((a) => a.id === alumnoActivoId);
    if (al) {
      const clasesAl = estado.clases
        .filter((c) => c.alumnoId === al.id)
        .sort((a, b) => b.fecha.localeCompare(a.fecha));
      const claseHoy = clasesAl.find((c) => c.fecha === fechaHoy);
      const recientes = clasesAl.filter((c) => c.fecha !== fechaHoy).slice(0, 3);
      const cancionesMap = new Map(estado.canciones.map((s) => [s.id, s]));
      const rep = calcularRepertorioAlumno(al, clasesAl, cancionesMap);

      const marcasAlMap = new Map(estado.marcas.filter((m) => m.alumnoId === al.id).map((m) => [m.ref, m]));
      const enProceso = listarEnProceso(marcasAlMap);

      let itemCounter = 1;
      const formatearClase = (cl) => {
        const itemsTxt = (cl.items || []).map((it) => {
          const sid = `i${itemCounter++}`;
          tablasCortas.items[sid] = it.id;
          const marcaNueva = it.nueva ? " [CANCIÓN NUEVA]" : it.nuevo ? " [NUEVO]" : "";
          const notaTxt = it.nota ? ` (${it.nota})` : "";
          return `  - ${sid} [${it.bloque}] ${it.texto}${marcaNueva}${notaTxt}`;
        }).join("\n");
        const prox = cl.proximaClase ? `\n  Próxima clase: ${cl.proximaClase}` : "";
        return `Fecha ${cl.fecha}:\n${itemsTxt || "  (vacía)"}${prox}`;
      };

      const fichaTxt = JSON.stringify(al.ficha || {});
      const repTxt = rep.length ? rep.map((r) => r.titulo).join(", ") : "(vacío)";
      const procTxt = enProceso.length
        ? enProceso.map((e) => `${e.etiqueta}${e.nota ? ` (${e.nota})` : ""}`).join("; ")
        : "(ninguno)";

      seccionAlumno = [
        `ALUMNO ABIERTO: ${al.nombre} (día: ${nombreDiaPorId(al.dia)}, estado: ${al.estado})`,
        `FICHA: ${fichaTxt}`,
        `REPERTORIO QUE YA TOCA (${rep.length}): ${repTxt}`,
        `EN PROCESO EN EL MÉTODO: ${procTxt}`,
        `HOJA DE HOY (${fechaHoy}):\n${claseHoy ? formatearClase(claseHoy) : "  (vacía todavía)"}`,
        recientes.length
          ? `ÚLTIMAS CLASES ANTERIORES:\n${recientes.map(formatearClase).join("\n")}`
          : "CLASES ANTERIORES: ninguna."
      ].join("\n");
    }
  }

  const historialTxt = historialChat.length
    ? "\nCONVERSACIÓN RECIENTE DEL PANEL:\n" + historialChat.slice(-4).map((m) => `${m.rol === "user" ? "Profesor" : "Asistente"}: ${m.texto}`).join("\n")
    : "";

  const textoContexto = [
    `HOY ES: ${fechaHoy} (${new Date().toLocaleDateString("es-AR", { weekday: "long" })})`,
    seccionAlumno,
    `\nALUMNOS DEL ESTUDIO (${listaAlumnos.length}):\n${listaAlumnos.join("\n") || "(ninguno todavía)"}`,
    `\nPEDIDOS A SACAR (${listaPedidos.length}):\n${listaPedidos.join("\n") || "(ninguno)"}`,
    `\nCATÁLOGO DE CANCIONES (${listaCanciones.length}):\n${listaCanciones.join("\n")}`,
    historialTxt
  ].join("\n");

  return { textoContexto, tablasCortas };
}

async function fetchConTimeout(url, options, timeoutMs = TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Envía el dictado a Gemini Flash-Lite y devuelve { ok, data: { acciones, respuesta, duda }, tablasCortas }
 * o { ok: false, codigo, mensajeUsuario }.
 */
export async function consultarGemini({ apiKey, textoUsuario, estado, alumnoActivoId, fechaHoy, historialChat }) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { ok: false, codigo: "OFFLINE", mensajeUsuario: "Sin conexión: quedó como nota pendiente" };
  }
  if (!apiKey || !apiKey.trim()) {
    return {
      ok: false,
      codigo: "NO_KEY",
      mensajeUsuario: "Falta cargar tu clave gratuita de Gemini en Ajustes: quedó como nota pendiente"
    };
  }

  const { textoContexto, tablasCortas } = construirContextoParaIA({
    estado,
    alumnoActivoId,
    fechaHoy,
    historialChat
  });

  const url = `${GEMINI_API_BASE}/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;
  const body = {
    systemInstruction: {
      parts: [{ text: obtenerSystemPrompt() }]
    },
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `${textoContexto}\n\nDICTADO / PEDIDO DEL PROFESOR:\n"""\n${textoUsuario}\n"""`
          }
        ]
      }
    ],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: GEMINI_RESPONSE_SCHEMA
    }
  };

  let resp = null;
  for (let intento = 0; intento < 2; intento++) {
    try {
      resp = await fetchConTimeout(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
    } catch (err) {
      if (err && err.name === "AbortError") {
        return { ok: false, codigo: "TIMEOUT", mensajeUsuario: "Gemini no respondió en 30 s: quedó como nota pendiente" };
      }
      return { ok: false, codigo: "NETWORK", mensajeUsuario: "Sin conexión: quedó como nota pendiente" };
    }

    if ((resp.status === 500 || resp.status === 503) && intento === 0) {
      await new Promise((r) => setTimeout(r, 2000));
      continue;
    }
    break;
  }

  if (!resp.ok) {
    if (resp.status === 429) {
      return { ok: false, codigo: "QUOTA", mensajeUsuario: "Se terminó la cuota gratis de hoy: quedó como nota pendiente" };
    }
    if (resp.status === 404) {
      return { ok: false, codigo: "MODEL_404", mensajeUsuario: "El modelo configurado ya no existe (revisá data/reglas-ia.js): quedó como nota pendiente" };
    }
    if (resp.status === 400 || resp.status === 401 || resp.status === 403) {
      return { ok: false, codigo: "AUTH", mensajeUsuario: "Clave de Gemini inválida o restringida: revisá Ajustes (quedó como nota pendiente)" };
    }
    return { ok: false, codigo: `HTTP_${resp.status}`, mensajeUsuario: `Error del servidor (${resp.status}): quedó como nota pendiente` };
  }

  try {
    const raw = await resp.json();
    const text = raw?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      return { ok: false, codigo: "EMPTY", mensajeUsuario: "No entendí: quedó como nota pendiente" };
    }
    const parsed = JSON.parse(text);
    if (!parsed || !Array.isArray(parsed.acciones)) {
      return { ok: false, codigo: "INVALID_JSON", mensajeUsuario: "No entendí: quedó como nota pendiente" };
    }
    return { ok: true, data: parsed, tablasCortas };
  } catch {
    return { ok: false, codigo: "PARSE", mensajeUsuario: "No entendí: quedó como nota pendiente" };
  }
}

/**
 * Prueba rápida de 1 llamada para el botón "Probar conexión" en Ajustes.
 */
export async function probarConexionGemini(apiKey) {
  if (!apiKey || !apiKey.trim()) {
    return { ok: false, mensaje: "Pegá primero tu API key gratuita de Google AI Studio." };
  }
  const url = `${GEMINI_API_BASE}/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;
  try {
    const resp = await fetchConTimeout(
      url,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: "Respondé únicamente: OK" }] }],
          generationConfig: { maxOutputTokens: 10 }
        })
      },
      15000
    );
    if (resp.ok) {
      return { ok: true, mensaje: `Conexión exitosa con ${GEMINI_MODEL}.` };
    }
    const errBody = await resp.text().catch(() => "");
    if (resp.status === 404) return { ok: false, mensaje: `Modelo "${GEMINI_MODEL}" no encontrado (404).` };
    if (resp.status === 429) return { ok: false, mensaje: "La clave conecta bien, pero la cuota gratuita del día está agotada (429)." };
    if (resp.status === 400 || resp.status === 401 || resp.status === 403) {
      return { ok: false, mensaje: "Clave rechazada por Google AI Studio. Revisá que esté copiada completa." };
    }
    return { ok: false, mensaje: `Error HTTP ${resp.status}. ${errBody.slice(0, 120)}` };
  } catch (err) {
    if (err?.name === "AbortError") return { ok: false, mensaje: "Tiempo agotado al probar conexión." };
    return { ok: false, mensaje: "No se pudo conectar con Google AI Studio (revisá internet)." };
  }
}
