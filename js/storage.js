// Capa de persistencia local en IndexedDB (`cuaderno_bateria`) + backups JSON validados.
// Reglas de convivencia en imanol-dev-create.github.io:
// - IndexedDB propia: `cuaderno_bateria` (el Método no usa IndexedDB).
// - localStorage: solo claves con prefijo `cuaderno_`. NUNCA `localStorage.clear()`.

import { CATALOGO_SEMILLA } from "../data/catalogo-canciones.js";
import {
  ahoraLocalISO,
  blobToDataUrl,
  dataUrlToBlob,
  esFechaValidaYYYYMMDD,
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

// --- Borradores de la barra: uno por alumno ("" = sin alumno abierto) ---
export function leerBorradores() {
  const crudo = leerLS(LS_KEYS.BORRADOR, "");
  try {
    const data = JSON.parse(crudo);
    if (data && typeof data === "object" && !Array.isArray(data)) return data;
  } catch {
    // Borrador suelto de la versión anterior, que guardaba un solo texto
  }
  return crudo ? { "": crudo } : {};
}

export function guardarBorradores(borradores) {
  escribirLS(LS_KEYS.BORRADOR, JSON.stringify(borradores));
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
    tx.onabort = () => reject(tx.error || new Error("Transacción cancelada"));
  });
}

/**
 * Ejecuta `trabajo(tx)` como todo o nada. Si algo falla a mitad de camino hay que cancelar a mano:
 * IndexedDB, por su cuenta, guardaría lo que se alcanzó a pedir antes del error.
 */
async function escribirTodoONada(stores, trabajo) {
  const db = await abrirDB();
  const tx = db.transaction(stores, "readwrite");
  const fin = txDone(tx);
  try {
    trabajo(tx);
  } catch (err) {
    fin.catch(() => {});
    tx.abort();
    throw err;
  }
  return fin;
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
 * Ordena un lote para que no choque consigo mismo: primero se sacan todos los registros tocados
 * y después se guardan los que quedan. Sin esto, cambiar una clase por otra del mismo día falla,
 * porque por un instante habría dos clases del mismo alumno en la misma fecha.
 */
export function prepararEscrituras(ops, claveDe) {
  return {
    borrar: ops.map((o) => ({ store: o.store, key: o.op === "put" ? o.value[claveDe(o.store)] : o.key })),
    guardar: ops.filter((o) => o.op === "put")
  };
}

/**
 * Aplica un conjunto de escrituras y borrados en UNA SOLA transacción atómica de IndexedDB.
 * ops: Array<{ store: string, op: "put" | "delete", value?: object, key?: string }>, un registro por op.
 */
export async function aplicarCambiosAtomicos(ops) {
  if (!ops || ops.length === 0) return;
  const storeSet = [...new Set(ops.map((o) => o.store))];
  return escribirTodoONada(storeSet, (tx) => {
    const { borrar, guardar } = prepararEscrituras(ops, (store) => tx.objectStore(store).keyPath);
    for (const b of borrar) tx.objectStore(b.store).delete(b.key);
    for (const g of guardar) tx.objectStore(g.store).put(g.value);
  });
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

const esTexto = (v) => typeof v === "string" && v.trim() !== "";
const esListaDeObjetos = (v) => Array.isArray(v) && v.every((x) => x && typeof x === "object");

// Qué tiene que cumplir cada registro del backup, y qué no se puede repetir dentro de su lista
const REGLAS_BACKUP = {
  alumnos: {
    nombre: "un alumno",
    valido: (a) => esTexto(a.id) && esTexto(a.nombre),
    unicos: [(a) => a.id]
  },
  clases: {
    nombre: "una clase",
    valido: (c) => esTexto(c.id) && esTexto(c.alumnoId) && esFechaValidaYYYYMMDD(c.fecha) &&
      ["items", "notasPendientes"].every((k) => c[k] === undefined || esListaDeObjetos(c[k])) &&
      (c.fotoIds === undefined || Array.isArray(c.fotoIds)),
    unicos: [(c) => c.id, (c) => `${c.alumnoId} ${c.fecha}`]
  },
  marcas: {
    nombre: "una marca del Método",
    valido: (m) => esTexto(m.key) && esTexto(m.alumnoId) && esTexto(m.ref) && ["bien", "proceso", "nada"].includes(m.estado),
    unicos: [(m) => m.key]
  },
  canciones: {
    nombre: "una canción",
    valido: (s) => esTexto(s.id) && esTexto(s.titulo),
    unicos: [(s) => s.id, (s) => s.tituloNorm || normalizarTexto(s.titulo)]
  },
  pedidos: {
    nombre: "un pedido",
    valido: (p) => esTexto(p.id) && esTexto(p.cancion),
    unicos: [(p) => p.id]
  },
  fotos: {
    nombre: "una foto",
    valido: (f) => esTexto(f.id) && esTexto(f.claseId) && typeof f.datos === "string" && /^data:[^,]*;base64,./.test(f.datos),
    unicos: [(f) => f.id]
  }
};

/**
 * Revisa cada registro de cada lista. Devuelve el problema en palabras, o null si está todo bien.
 */
function buscarRegistroRoto(backup) {
  for (const [lista, regla] of Object.entries(REGLAS_BACKUP)) {
    const vistos = regla.unicos.map(() => new Set());
    for (const [i, registro] of backup[lista].entries()) {
      if (!registro || typeof registro !== "object" || !regla.valido(registro)) {
        return `Hay ${regla.nombre} con datos rotos (número ${i + 1} de la lista "${lista}").`;
      }
      for (const [u, claveDe] of regla.unicos.entries()) {
        const clave = claveDe(registro);
        if (vistos[u].has(clave)) return `Hay un registro repetido (número ${i + 1} de la lista "${lista}").`;
        vistos[u].add(clave);
      }
    }
  }
  return null;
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
  // `marcas` y `fotos` pueden faltar, pero si están tienen que ser listas
  const marcas = data.marcas ?? [];
  const fotos = data.fotos ?? [];
  if (!Array.isArray(marcas) || !Array.isArray(fotos)) {
    return { ok: false, error: "El archivo está dañado: las marcas o las fotos no se pueden leer." };
  }

  const backup = { ...data, marcas, fotos };
  const roto = buscarRegistroRoto(backup);
  if (roto) return { ok: false, error: roto };

  if (backup.alumnos.length === 0 && estadoActual?.alumnos.length > 0) {
    return { ok: false, error: "El backup no tiene ningún alumno: restaurarlo borraría los que tenés cargados." };
  }

  // Comparación de fechas para avisar si el backup es más viejo que los datos actuales
  const ultimaFechaBackup = obtenerUltimaFechaClases(data.clases);
  const ultimaFechaActual = estadoActual ? obtenerUltimaFechaClases(estadoActual.clases) : null;
  const esMasViejo = Boolean(ultimaFechaBackup && ultimaFechaActual && ultimaFechaBackup < ultimaFechaActual);

  // Qué quedaría con menos registros que ahora
  const pierde = ["alumnos", "clases", "marcas", "pedidos"]
    .filter((lista) => backup[lista].length < (estadoActual?.[lista]?.length || 0))
    .map((lista) => `${lista}: de ${estadoActual[lista].length} a ${backup[lista].length}`);

  return {
    ok: true,
    backup,
    resumen: {
      exportadoEn: data.exportadoEn || "",
      ultimaFechaBackup,
      ultimaFechaActual,
      esMasViejo,
      pierde,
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
 * Paso 3 de restauración: convierte las fotos, descarga una copia de lo que hay ahora y recién ahí
 * reemplaza todo, en una sola operación. Si algo falla en cualquier paso, los datos no cambian.
 * Devuelve el nombre de la copia previa (o "" si el cuaderno estaba vacío).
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

  const actual = await cargarEstadoCompleto();
  const hayDatos = ["alumnos", "clases", "marcas", "pedidos"].some((lista) => actual[lista].length > 0);
  const copiaPrevia = hayDatos ? (await descargarBackupJSON("antes-de-restaurar")).nombre : "";

  await escribirTodoONada(STORES, (tx) => {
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
  });

  // Que no falte ninguna canción del catálogo semilla. Si falla, se vuelve a intentar al abrir la app
  await sembrarCatalogoInicial().catch(() => {});
  return copiaPrevia;
}
