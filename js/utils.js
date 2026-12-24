// Utilidades generales: fechas locales (sin bug UTC), normalización, DOM seguro e imágenes WebP.

export const DIAS_SEMANA = [
  { id: "lun", corto: "Lun", nombre: "Lunes" },
  { id: "mar", corto: "Mar", nombre: "Martes" },
  { id: "mie", corto: "Mié", nombre: "Miércoles" },
  { id: "jue", corto: "Jue", nombre: "Jueves" },
  { id: "vie", corto: "Vie", nombre: "Viernes" }
];

export const TODOS_LOS_DIAS = [
  ...DIAS_SEMANA,
  { id: "esporadico", corto: "Esporádicos", nombre: "Esporádicos" }
];

const NOMBRES_DIA = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const NOMBRES_MES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"
];

/**
 * Devuelve la fecha local en formato AAAA-MM-DD (nunca usa toISOString/UTC,
 * evitando que clases después de las 21:00 en Argentina salten al día siguiente).
 */
export function hoyLocal(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Devuelve sello de tiempo ISO con zona horaria local (ej. 2026-12-24T18:40:12-03:00).
 */
export function ahoraLocalISO(date = new Date()) {
  const tzMin = -date.getTimezoneOffset();
  const signo = tzMin >= 0 ? "+" : "-";
  const absMin = Math.abs(tzMin);
  const hh = String(Math.floor(absMin / 60)).padStart(2, "0");
  const mm = String(absMin % 60).padStart(2, "0");
  const fecha = hoyLocal(date);
  const hora = [
    String(date.getHours()).padStart(2, "0"),
    String(date.getMinutes()).padStart(2, "0"),
    String(date.getSeconds()).padStart(2, "0")
  ].join(":");
  return `${fecha}T${hora}${signo}${hh}:${mm}`;
}

/**
 * Devuelve el día de semana actual para seleccionar la solapa inicial (lun..vie; finde -> lun).
 */
export function diaSemanaActual(date = new Date()) {
  const map = ["lun", "lun", "mar", "mie", "jue", "vie", "lun"];
  return map[date.getDay()] || "lun";
}

export function esFechaValidaYYYYMMDD(str) {
  if (typeof str !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function formatearFechaHumana(fechaStr) {
  if (!esFechaValidaYYYYMMDD(fechaStr)) return fechaStr || "";
  const [y, m, d] = fechaStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const hoy = hoyLocal();
  const base = `${NOMBRES_DIA[dt.getDay()]} ${d} de ${NOMBRES_MES[m - 1]}`;
  const sufijoAnio = y !== new Date().getFullYear() ? ` de ${y}` : "";
  if (fechaStr === hoy) return `${base}${sufijoAnio} · Hoy`;
  return `${base}${sufijoAnio}`;
}

export function formatearFechaCorta(fechaStr) {
  if (!esFechaValidaYYYYMMDD(fechaStr)) return fechaStr || "";
  const [y, m, d] = fechaStr.split("-");
  return `${d}/${m}/${y}`;
}

export function nombreDiaPorId(diaId) {
  const found = TODOS_LOS_DIAS.find((d) => d.id === diaId);
  return found ? found.nombre : diaId;
}

export function diasDesde(isoOrDateStr) {
  if (!isoOrDateStr) return null;
  const dt = new Date(isoOrDateStr);
  if (Number.isNaN(dt.getTime())) return null;
  const diffMs = Date.now() - dt.getTime();
  return Math.max(0, Math.floor(diffMs / 86400000));
}

export function normalizarTexto(str) {
  if (typeof str !== "string") return "";
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function generarId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

/**
 * Helper seguro para construir elementos del DOM usando siempre textContent
 * para cadenas de texto (evita inyección HTML / XSS).
 */
export function el(tag, attrs = null, ...children) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [key, val] of Object.entries(attrs)) {
      if (val === null || val === undefined || val === false) continue;
      if (key === "className") {
        node.className = val;
      } else if (key === "dataset" && typeof val === "object") {
        for (const [dk, dv] of Object.entries(val)) {
          if (dv !== undefined && dv !== null) node.dataset[dk] = String(dv);
        }
      } else if (key.startsWith("on") && typeof val === "function") {
        node.addEventListener(key.slice(2).toLowerCase(), val);
      } else if (key === "checked" || key === "disabled" || key === "readOnly" || key === "selected") {
        node[key] = Boolean(val);
      } else if (key === "value") {
        node.value = val;
      } else {
        node.setAttribute(key, String(val));
      }
    }
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    if (typeof child === "string" || typeof child === "number") {
      node.appendChild(document.createTextNode(String(child)));
    } else if (child instanceof Node) {
      node.appendChild(child);
    }
  }
  return node;
}

export function limpiarNodo(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

/**
 * Comprime una imagen (File, Blob o video frame) a WebP (lado mayor maxSide px) SIN espejar.
 */
export async function comprimirImagenWebP(source, maxSide = 1600, quality = 0.72) {
  let width = 0;
  let height = 0;
  let drawSource = null;
  let objectUrl = null;

  try {
    if (typeof HTMLVideoElement !== "undefined" && source instanceof HTMLVideoElement) {
      width = source.videoWidth;
      height = source.videoHeight;
      drawSource = source;
    } else {
      objectUrl = URL.createObjectURL(source);
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = reject;
        i.src = objectUrl;
      });
      width = img.naturalWidth;
      height = img.naturalHeight;
      drawSource = img;
    }

    const scale = Math.min(1, maxSide / Math.max(width, height, 1));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    // Dibujar sin espejar para que hojas manuscritas se lean al derecho
    ctx.drawImage(drawSource, 0, 0, targetW, targetH);

    const blob = await new Promise((resolve) => {
      canvas.toBlob((b) => {
        if (b && b.size > 0) return resolve(b);
        canvas.toBlob((jb) => resolve(jb), "image/jpeg", 0.8);
      }, "image/webp", quality);
    });

    return { blob, tipo: blob.type || "image/webp" };
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export function dataUrlToBlob(dataUrl) {
  const parts = String(dataUrl).split(",");
  if (parts.length !== 2) throw new Error("Formato de imagen inválido en backup");
  const mimeMatch = parts[0].match(/data:([^;]+);base64/);
  const mime = mimeMatch ? mimeMatch[1] : "image/webp";
  const binStr = atob(parts[1]);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}
