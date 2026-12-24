// Capa de persistencia local en IndexedDB (`cuaderno_bateria`) + backups JSON validados.
// Reglas de convivencia en imanol-dev-create.github.io:
// - IndexedDB propia: `cuaderno_bateria` (el Método no usa IndexedDB).
// - localStorage: solo claves con prefijo `cuaderno_`. NUNCA `localStorage.clear()`.

import { CATALOGO_SEMILLA } from "../data/catalogo-canciones.js";
import {
  ahoraLocalISO,
  blobToDataUrl,
  dataUrlToBlob,
  generarId,
  hoyLocal,
  normalizarTexto
} from "./utils.js";

export const DB_NAME = "cuaderno_bateria";
export const DB_VERSION = 1;
export const SCHEMA_VERSION = 1;

export const STORES = ["alumnos", "clases", "marcas", "canciones", "pedidos", "fotos", "config"];

export const LS_KEYS = {
  API_KEY: "cuaderno_api_key",
  BORRADOR: "cuaderno_borrador",
  ULTIMO_BACKUP: "cuaderno_ultimo_backup",
  OCULTAR_NOTAS: "cuaderno_ocultar_notas"
};

let dbInstance = null;

// --- Helpers seguros de localStorage (siempre con prefijo `cuaderno_`) ---
export function leerLS(clave, fallback = "") {
  try {
    const val = localStorage.getItem(clave);
    return val === null ? fallback : val;
  } catch {
    return fallback;
  }
}

export function escribirLS(clave, valor) {
  try {
    if (valor === null || valor === undefined) {
      localStorage.removeItem(clave);
    } else {
      localStorage.setItem(clave, String(valor));
    }
  } catch {
    // Ignorar en entornos sin localStorage
  }
}

// --- Detector de segunda pestaña abierta ---
export function iniciarDetectorPestanaDuplicada(onDuplicada) {
  const tabId = generarId();
  if (typeof BroadcastChannel !== "undefined") {
    const ch = new BroadcastChannel("cuaderno_bateria_pestanas");
    ch.onmessage = (ev) => {
      if (!ev.data || ev.data.from === tabId) return;
      if (ev.data.type === "PING") {
        ch.postMessage({ type: "PONG", from: tabId });
        onDuplicada();
      } else if (ev.data.type === "PONG") {
        onDuplicada();
      }
    };
    ch.postMessage({ type: "PING", from: tabId });
    return () => ch.close();
  }
  return () => {};
}

// --- Persistencia del navegador ---
export async function solicitarPersistencia() {
  try {
    if (navigator.storage && typeof navigator.storage.persist === "function") {
      return await navigator.storage.persist();
    }
  } catch {
    // Ignorar
  }
  return false;
}

export async function verificarPersistencia() {
  try {
    if (navigator.storage && typeof navigator.storage.persisted === "function") {
      return await navigator.storage.persisted();
    }
  } catch {
    // Ignorar
  }
  return false;
}

// --- Apertura de IndexedDB ---
export function abrirDB() {
  if (dbInstance) return Promise.resolve(dbInstance);

  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (ev) => {
      const db = ev.target.result;

      if (!db.objectStoreNames.contains("alumnos")) {
        const st = db.createObjectStore("alumnos", { keyPath: "id" });
        st.createIndex("dia", "dia", { unique: false });
      }
      if (!db.objectStoreNames.contains("clases")) {
        const st = db.createObjectStore("clases", { keyPath: "id" });
        st.createIndex("alumnoId", "alumnoId", { unique: false });
        st.createIndex("alumno_fecha", ["alumnoId", "fecha"], { unique: true });
      }
      if (!db.objectStoreNames.contains("marcas")) {
        const st = db.createObjectStore("marcas", { keyPath: "key" });
        st.createIndex("alumnoId", "alumnoId", { unique: false });
      }
      if (!db.objectStoreNames.contains("canciones")) {
        const st = db.createObjectStore("canciones", { keyPath: "id" });
        st.createIndex("tituloNorm", "tituloNorm", { unique: true });
      }
      if (!db.objectStoreNames.contains("pedidos")) {
        const st = db.createObjectStore("pedidos", { keyPath: "id" });
        st.createIndex("alumnoId", "alumnoId", { unique: false });
      }
      if (!db.objectStoreNames.contains("fotos")) {
        const st = db.createObjectStore("fotos", { keyPath: "id" });
        st.createIndex("claseId", "claseId", { unique: false });
      }
      if (!db.objectStoreNames.contains("config")) {
        db.createObjectStore("config", { keyPath: "clave" });
      }
    };

    req.onsuccess = (ev) => {
      dbInstance = ev.target.result;
      dbInstance.onversionchange = () => {
        dbInstance.close();
        dbInstance = null;
        if (typeof window !== "undefined") window.location.reload();
      };
      resolve(dbInstance);
    };

    req.onerror = () => reject(req.error || new Error("No se pudo abrir IndexedDB"));
  });
}

function reqPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Error en transacción de IndexedDB"));
    tx.onabort = () => reject(tx.error || new Error("Transacción cancelada"));
  });
}

export async function leerTodo(storeName) {
  const db = await abrirDB();
  const tx = db.transaction(storeName, "readonly");
  return reqPromise(tx.objectStore(storeName).getAll());
}

export async function leerPorClave(storeName, key) {
  const db = await abrirDB();
  const tx = db.transaction(storeName, "readonly");
  return reqPromise(tx.objectStore(storeName).get(key));
}

export async function leerFotosDeClase(claseId) {
  const db = await abrirDB();
  const tx = db.transaction("fotos", "readonly");
  const idx = tx.objectStore("fotos").index("claseId");
  return reqPromise(idx.getAll(claseId));
}

export async function guardarConfig(clave, valor) {
  const db = await abrirDB();
  const tx = db.transaction("config", "readwrite");
  tx.objectStore("config").put({ clave, valor, modificadoEn: ahoraLocalISO() });
  return txDone(tx);
}

export async function leerConfig(clave, fallback = null) {
  const rec = await leerPorClave("config", clave);
  return rec ? rec.valor : fallback;
}

/**
 * Carga el estado completo en memoria (sin los blobs pesados de fotos, que se leen bajo demanda).
 */
export async function cargarEstadoCompleto() {
  const db = await abrirDB();
  const tx = db.transaction(["alumnos", "clases", "marcas", "canciones", "pedidos", "config"], "readonly");
  const [alumnos, clases, marcas, canciones, pedidos, configs] = await Promise.all([
    reqPromise(tx.objectStore("alumnos").getAll()),
    reqPromise(tx.objectStore("clases").getAll()),
    reqPromise(tx.objectStore("marcas").getAll()),
    reqPromise(tx.objectStore("canciones").getAll()),
    reqPromise(tx.objectStore("pedidos").getAll()),
    reqPromise(tx.objectStore("config").getAll())
  ]);

  const configMap = {};
  for (const c of configs) configMap[c.clave] = c.valor;

  return { alumnos, clases, marcas, canciones, pedidos, config: configMap };
}

/**
 * Aplica un conjunto de escrituras y borrados en UNA SOLA transacción atómica de IndexedDB.
 * ops: Array<{ store: string, op: "put" | "delete", value?: object, key?: string }>
 */
export async function aplicarCambiosAtomicos(ops) {
  if (!ops || ops.length === 0) return;
  const storeSet = [...new Set(ops.map((o) => o.store))];
  const db = await abrirDB();
  const tx = db.transaction(storeSet, "readwrite");

  for (const o of ops) {
    const st = tx.objectStore(o.store);
    if (o.op === "put") {
      st.put(o.value);
    } else if (o.op === "delete") {
      st.delete(o.key);
    }
  }
  return txDone(tx);
}

// --- Migraciones de esquema ---
const MIGRACIONES = {
  // Futuras migraciones: 1: async (db) => { ... }
};

export async function verificarYMigrarEsquema() {
  const actual = await leerConfig("schemaVersion", null);
  if (actual === null) {
    await guardarConfig("schemaVersion", SCHEMA_VERSION);
    return;
  }
  if (actual < SCHEMA_VERSION) {
    // Descarga backup automático de seguridad antes de migrar
    try {
      await descargarBackupJSON("pre-migracion");
    } catch {
      // No bloquear migración si el navegador bloquea descarga automática
    }
    let v = actual;
    while (v < SCHEMA_VERSION) {
      if (typeof MIGRACIONES[v] === "function") {
        await MIGRACIONES[v]();
      }
      v++;
    }
    await guardarConfig("schemaVersion", SCHEMA_VERSION);
  }
}

// --- Semilla del catálogo de 127 canciones ---
export async function sembrarCatalogoInicial() {
  const existentes = await leerTodo("canciones");
  const normSet = new Set(existentes.map((c) => c.tituloNorm));
  const ahora = ahoraLocalISO();
  const ops = [];

  for (const sem of CATALOGO_SEMILLA) {
    const norm = normalizarTexto(sem.titulo);
    if (!norm || normSet.has(norm)) continue;
    normSet.add(norm);
    ops.push({
      store: "canciones",
      op: "put",
      value: {
        id: generarId(),
        titulo: sem.titulo,
        artista: sem.artista || "",
        alias: Array.isArray(sem.alias) ? sem.alias : [],
        tituloNorm: norm,
        origen: "semilla",
        creadoEn: ahora,
        modificadoEn: ahora
      }
    });
  }

  if (ops.length > 0) {
    await aplicarCambiosAtomicos(ops);
  }
  return ops.length;
}

// --- Backup y Restauración validada en 3 pasos ---
export async function construirObjetoBackup() {
  const [alumnos, clases, marcas, canciones, pedidos, fotosRaw, configs] = await Promise.all([
    leerTodo("alumnos"),
    leerTodo("clases"),
    leerTodo("marcas"),
    leerTodo("canciones"),
    leerTodo("pedidos"),
    leerTodo("fotos"),
    leerTodo("config")
  ]);

  const configObj = {};
  for (const c of configs) {
    // Garantía: jamás exportar claves sensibles ni API keys
    if (c.clave === "apiKey" || c.clave === LS_KEYS.API_KEY) continue;
    configObj[c.clave] = c.valor;
  }

  const fotos = [];
  for (const f of fotosRaw) {
    const datos = await blobToDataUrl(f.blob);
    fotos.push({
      id: f.id,
      claseId: f.claseId,
      tipo: f.tipo || f.blob?.type || "image/webp",
      creadoEn: f.creadoEn || "",
      datos
    });
  }

  return {
    formato: "cuaderno-bateria",
    schemaVersion: SCHEMA_VERSION,
    exportadoEn: ahoraLocalISO(),
    alumnos,
    clases,
    marcas,
    canciones,
    pedidos,
    config: configObj,
    fotos
  };
}

export async function descargarBackupJSON(sufijo = "") {
  const obj = await construirObjetoBackup();
  const json = JSON.stringify(obj, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const now = new Date();
  const fecha = hoyLocal(now);
  const hhmm = String(now.getHours()).padStart(2, "0") + String(now.getMinutes()).padStart(2, "0");
  const extra = sufijo ? `-${sufijo}` : "";
  const nombre = `cuaderno-${fecha}-${hhmm}${extra}.json`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  const ahora = ahoraLocalISO(now);
  await guardarConfig("ultimoBackup", ahora);
  escribirLS(LS_KEYS.ULTIMO_BACKUP, ahora);
  return { nombre, exportadoEn: ahora, conteos: {
    alumnos: obj.alumnos.length,
    clases: obj.clases.length,
    marcas: obj.marcas.length,
    canciones: obj.canciones.length,
    pedidos: obj.pedidos.length,
    fotos: obj.fotos.length
  }};
}

/**
 * Paso 1 de restauración: valida completamente el JSON sin tocar IndexedDB.
 */
export function validarBackupJSON(textoJson, estadoActual = null) {
  let data;
  try {
    data = JSON.parse(textoJson);
  } catch {
    return { ok: false, error: "El archivo no es un JSON válido." };
  }

  if (!data || typeof data !== "object") {
    return { ok: false, error: "El archivo está vacío o dañado." };
  }
  if (data.formato !== "cuaderno-bateria") {
    return { ok: false, error: "Este archivo no corresponde a un backup del Cuaderno de Batería." };
  }
  if (typeof data.schemaVersion !== "number" || data.schemaVersion < 1) {
    return { ok: false, error: "Falta la versión del formato en el archivo." };
  }
  if (data.schemaVersion > SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Este backup es de una versión más nueva (v${data.schemaVersion}) que esta app (v${SCHEMA_VERSION}). Actualizá la app primero.`
    };
  }

  const arraysRequeridos = ["alumnos", "clases", "canciones", "pedidos"];
  for (const campo of arraysRequeridos) {
    if (!Array.isArray(data[campo])) {
      return { ok: false, error: `El archivo está incompleto: falta la lista "${campo}".` };
    }
  }
  const marcas = Array.isArray(data.marcas) ? data.marcas : [];
  const fotos = Array.isArray(data.fotos) ? data.fotos : [];

  for (const a of data.alumnos) {
    if (!a?.id || !a?.nombre) return { ok: false, error: "Hay un alumno inválido en el archivo." };
  }
  for (const c of data.clases) {
    if (!c?.id || !c?.alumnoId || !c?.fecha) return { ok: false, error: "Hay una clase inválida en el archivo." };
  }
  for (const m of marcas) {
    if (!m?.key || !m?.alumnoId || !m?.ref) return { ok: false, error: "Hay una marca del Método inválida en el archivo." };
  }
  for (const f of fotos) {
    if (!f?.id || !f?.claseId || typeof f?.datos !== "string") {
      return { ok: false, error: "Hay una foto inválida en el archivo." };
    }
  }

  // Comparación de fechas para avisar si el backup es más viejo que los datos actuales
  const ultimaFechaBackup = obtenerUltimaFechaClases(data.clases);
  const ultimaFechaActual = estadoActual ? obtenerUltimaFechaClases(estadoActual.clases) : null;
  const esMasViejo = Boolean(ultimaFechaBackup && ultimaFechaActual && ultimaFechaBackup < ultimaFechaActual);

  return {
    ok: true,
    backup: { ...data, marcas, fotos },
    resumen: {
      exportadoEn: data.exportadoEn || "",
      ultimaFechaBackup,
      ultimaFechaActual,
      esMasViejo,
      conteos: {
        alumnos: data.alumnos.length,
        clases: data.clases.length,
        marcas: marcas.length,
        canciones: data.canciones.length,
        pedidos: data.pedidos.length,
        fotos: fotos.length
      }
    }
  };
}

function obtenerUltimaFechaClases(clases) {
  let max = null;
  for (const c of clases || []) {
    if (c.fecha && (!max || c.fecha > max)) max = c.fecha;
  }
  return max;
}

/**
 * Paso 3 de restauración: convierte fotos antes de abrir la transacción y reemplaza todo atómicamente.
 */
export async function restaurarBackupAtomico(backup) {
  // Decodificar todas las fotos ANTES de tocar la base (si falla una, no tocamos nada)
  const fotosDecodificadas = [];
  for (const f of backup.fotos || []) {
    const blob = dataUrlToBlob(f.datos);
    fotosDecodificadas.push({
      id: f.id,
      claseId: f.claseId,
      tipo: f.tipo || blob.type || "image/webp",
      creadoEn: f.creadoEn || ahoraLocalISO(),
      blob
    });
  }

  const db = await abrirDB();
  const tx = db.transaction(STORES, "readwrite");

  for (const name of STORES) {
    tx.objectStore(name).clear();
  }

  for (const a of backup.alumnos) tx.objectStore("alumnos").put(a);
  for (const c of backup.clases) tx.objectStore("clases").put(c);
  for (const m of backup.marcas || []) tx.objectStore("marcas").put(m);
  for (const s of backup.canciones) {
    const tituloNorm = s.tituloNorm || normalizarTexto(s.titulo);
    tx.objectStore("canciones").put({ ...s, tituloNorm });
  }
  for (const p of backup.pedidos) tx.objectStore("pedidos").put(p);
  for (const f of fotosDecodificadas) tx.objectStore("fotos").put(f);

  const cfg = backup.config && typeof backup.config === "object" ? backup.config : {};
  const ahora = ahoraLocalISO();
  for (const [clave, valor] of Object.entries(cfg)) {
    if (clave === "apiKey" || clave === LS_KEYS.API_KEY) continue;
    tx.objectStore("config").put({ clave, valor, modificadoEn: ahora });
  }
  tx.objectStore("config").put({ clave: "schemaVersion", valor: SCHEMA_VERSION, modificadoEn: ahora });

  await txDone(tx);

  // Asegurar que no falte ninguna canción del catálogo semilla
  await sembrarCatalogoInicial();
}
