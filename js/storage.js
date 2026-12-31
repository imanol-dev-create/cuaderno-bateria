// Guardado en el navegador (IndexedDB `cuaderno_bateria`) y backups.
// Convivencia con el Método, que está en la misma dirección: base propia, claves de localStorage
// con prefijo `cuaderno_` y NUNCA `localStorage.clear()`.

import { completarAlumno, migrarDesdeV1, separarFills } from "./ficha.js";
import { ahoraLocalISO, hoyLocal } from "./utils.js";

const DB_NAME = "cuaderno_bateria";
const DB_VERSION = 3;
export const SCHEMA_VERSION = 3; // Versión del formato de los backups
const STORES = ["alumnos", "marcas"];

export const LS_KEYS = {
  API_KEY: "cuaderno_api_key",
  ULTIMO_BACKUP: "cuaderno_ultimo_backup"
};

let dbInstance = null;

// ---------- localStorage ----------

export function leerLS(clave) {
  try {
    return localStorage.getItem(clave) || "";
  } catch {
    return "";
  }
}

export function escribirLS(clave, valor) {
  try {
    localStorage.setItem(clave, String(valor));
  } catch {
    // Sin localStorage la app igual funciona: solo no recuerda la clave
  }
}

// ---------- Navegador ----------

let canal = null; // Con las otras pestañas de la app, si hay

/**
 * Avisa si la app está abierta en dos pestañas, y cuándo deja de estarlo: alHaber(true | false).
 * alCambiar corre cuando la otra guardó algo: hay que volver a leer, o el próximo cambio de esta pisaría lo de aquella.
 */
export function vigilarOtraPestana({ alHaber, alCambiar }) {
  if (typeof BroadcastChannel === "undefined") return;
  canal = new BroadcastChannel("cuaderno_bateria_pestanas");
  const decir = (type) => canal.postMessage({ type });
  canal.onmessage = ({ data }) => {
    if (data?.type === "CAMBIO") {
      alCambiar();
      return;
    }
    const seFue = data?.type === "CHAU";
    alHaber(!seFue);
    if (seFue) decir("PING"); // Por si queda una tercera
    else if (data?.type === "PING") decir("PONG");
  };
  decir("PING");
  addEventListener("pagehide", () => decir("CHAU"));
  addEventListener("pageshow", (ev) => { // Volvió con el botón Atrás: mientras tanto pudo cambiar algo
    if (!ev.persisted) return;
    decir("PING");
    alCambiar();
  });
}

/** Pide que el navegador no borre los datos por falta de espacio. */
export async function pedirPersistencia() {
  try {
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch {
    return false;
  }
}

// ---------- IndexedDB ----------

const pedir = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

function abrirDB() {
  if (dbInstance) return Promise.resolve(dbInstance);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (ev) => {
      const db = req.result;
      if (!db.objectStoreNames.contains("alumnos")) db.createObjectStore("alumnos", { keyPath: "id" });
      if (!db.objectStoreNames.contains("marcas")) db.createObjectStore("marcas", { keyPath: "key" });
      if (ev.oldVersion > 0) convertirBase(req.transaction, ev.oldVersion);
    };
    req.onsuccess = () => {
      dbInstance = req.result;
      dbInstance.onversionchange = () => {
        dbInstance.close();
        location.reload();
      };
      resolve(dbInstance);
    };
    req.onblocked = () => reject(new Error("Hay otra pestaña con la versión anterior abierta. Cerrala y recargá esta."));
    req.onerror = () => reject(req.error);
  });
}

/** Las listas de la versión 1 (clases, fotos...) quedan guardadas sin usarse, por si hiciera falta volver atrás. */
async function convertirBase(tx, version) {
  try {
    const nombres = version === 1 ? ["alumnos", "clases", "marcas", "canciones", "pedidos"] : STORES;
    const listas = await Promise.all(nombres.map((n) => pedir(tx.objectStore(n).getAll())));
    const datos = Object.fromEntries(nombres.map((n, i) => [n, listas[i]]));
    const nuevo = separarFills(version === 1 ? migrarDesdeV1(datos) : datos);
    tx.objectStore("marcas").clear();
    for (const store of STORES) for (const registro of nuevo[store]) tx.objectStore(store).put(registro);
  } catch {
    tx.abort();
  }
}

/** Ejecuta `trabajo(tx)` como todo o nada: si algo falla a mitad de camino, no queda nada a medias. */
async function escribirTodoONada(trabajo) {
  const db = await abrirDB();
  const tx = db.transaction(STORES, "readwrite");
  const fin = new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error("No se pudo guardar"));
  });
  try {
    trabajo(tx);
  } catch (err) {
    // Hay que cancelar a mano: IndexedDB guardaría lo que se alcanzó a pedir antes del error
    fin.catch(() => {});
    tx.abort();
    throw err;
  }
  await fin;
  canal?.postMessage({ type: "CAMBIO" });
}

export async function cargarEstado() {
  const db = await abrirDB();
  const tx = db.transaction(STORES, "readonly");
  const [alumnos, marcas] = await Promise.all(STORES.map((s) => pedir(tx.objectStore(s).getAll())));
  return { alumnos: alumnos.map(completarAlumno), marcas };
}

/** ops: [{ store, op: "put" | "delete", value?, key? }] */
export function guardar(ops) {
  return escribirTodoONada((tx) => {
    for (const o of ops) {
      if (o.op === "put") tx.objectStore(o.store).put(o.value);
      else tx.objectStore(o.store).delete(o.key);
    }
  });
}

// ---------- Backup ----------

export async function descargarBackup(sufijo = "") {
  const { alumnos, marcas } = await cargarEstado();
  const ahora = ahoraLocalISO();
  const backup = { formato: "cuaderno-bateria", schemaVersion: SCHEMA_VERSION, exportadoEn: ahora, alumnos, marcas };
  const nombre = `ficha-alumnos-${hoyLocal()}-${ahora.slice(11, 16).replace(":", "")}${sufijo ? `-${sufijo}` : ""}.json`;

  const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  escribirLS(LS_KEYS.ULTIMO_BACKUP, ahora);
  return nombre;
}

const esTexto = (v) => typeof v === "string" && v.trim() !== "";
const esObjeto = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const listaValida = (lista, valido) => lista === undefined || (Array.isArray(lista) && lista.every((x) => esObjeto(x) && valido(x)));

const REGISTRO_VALIDO = {
  alumnos: (a) => esTexto(a.id) && esTexto(a.nombre) &&
    listaValida(a.repertorio, (c) => esTexto(c.id) && esTexto(c.titulo)) &&
    listaValida(a.pedidos, (p) => esTexto(p.id) && esTexto(p.titulo)) &&
    listaValida(a.notas, (n) => esTexto(n.id) && esTexto(n.texto)) &&
    [a.datos, a.aclaraciones].every((x) => x === undefined || esObjeto(x)),
  marcas: (m) => esTexto(m.key) && esTexto(m.alumnoId) && esTexto(m.ref) && ["bien", "proceso", "nada"].includes(m.estado)
};

function buscarRegistroRoto(datos) {
  for (const [lista, clave] of [["alumnos", "id"], ["marcas", "key"]]) {
    const vistos = new Set();
    for (const [i, registro] of datos[lista].entries()) {
      const donde = `(número ${i + 1} de la lista "${lista}")`;
      if (!esObjeto(registro) || !REGISTRO_VALIDO[lista](registro)) return `Hay un registro con datos rotos ${donde}.`;
      if (vistos.has(registro[clave])) return `Hay un registro repetido ${donde}.`;
      vistos.add(registro[clave]);
    }
  }
  return null;
}

/** Revisa el archivo entero sin tocar nada. Acepta también los backups de las versiones anteriores. */
export function validarBackup(textoJson, actual) {
  const error = (mensaje) => ({ ok: false, error: mensaje });
  let data;
  try {
    data = JSON.parse(textoJson);
  } catch {
    return error("El archivo está cortado o no es un backup.");
  }
  if (!esObjeto(data) || data.formato !== "cuaderno-bateria") return error("Este archivo no es un backup de la Ficha de alumnos.");
  if (!(data.schemaVersion >= 1)) return error("Al archivo le falta la versión.");
  if (data.schemaVersion > SCHEMA_VERSION) return error("Este backup es de una versión más nueva de la app. Recargá la página y probá de nuevo.");
  if (!Array.isArray(data.alumnos) || !Array.isArray(data.marcas ?? [])) return error("El archivo está incompleto.");

  let datos = { alumnos: data.alumnos, marcas: data.marcas ?? [] };
  if (data.schemaVersion === 1) {
    try {
      datos = migrarDesdeV1(data);
    } catch {
      return error("El backup es de la versión anterior y tiene datos rotos.");
    }
  }
  const roto = buscarRegistroRoto(datos);
  if (roto) return error(roto);
  if (datos.alumnos.length === 0 && actual.alumnos.length > 0) {
    return error("El backup no tiene ningún alumno: restaurarlo borraría los que tenés cargados.");
  }
  if (data.schemaVersion < 3) datos = separarFills(datos);
  return { ok: true, datos, exportadoEn: data.exportadoEn || "" };
}

/**
 * Descarga una copia de lo que hay y recién ahí reemplaza todo, en una sola operación.
 * Devuelve el nombre de esa copia, o "" si no había nada.
 */
export async function restaurarBackup(datos) {
  const roto = buscarRegistroRoto(datos);
  if (roto) throw new Error(roto);
  const actual = await cargarEstado();
  const copia = actual.alumnos.length > 0 ? await descargarBackup("antes-de-restaurar") : "";
  await escribirTodoONada((tx) => {
    for (const store of STORES) {
      tx.objectStore(store).clear();
      for (const registro of datos[store]) tx.objectStore(store).put(store === "alumnos" ? completarAlumno(registro) : registro);
    }
  });
  return copia;
}
