// Utilidades generales: fechas, texto y armado seguro de la pantalla.

export const DIAS_SEMANA = [
  { id: "lun", nombre: "Lunes" },
  { id: "mar", nombre: "Martes" },
  { id: "mie", nombre: "Miércoles" },
  { id: "jue", nombre: "Jueves" },
  { id: "vie", nombre: "Viernes" },
  { id: "sab", nombre: "Sábado" },
  { id: "dom", nombre: "Domingo" }
];

export const ESPORADICO = "esporadico";
export const TODOS_LOS_DIAS = [...DIAS_SEMANA, { id: ESPORADICO, nombre: "Esporádicos" }];

const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"
];

/** Fecha local AAAA-MM-DD (nunca UTC: después de las 21 h en Argentina ya sería el día siguiente). */
export function hoyLocal(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Sello de tiempo con zona horaria local (ej. 2026-12-24T18:40:12-03:00). */
export function ahoraLocalISO(date = new Date()) {
  const min = -date.getTimezoneOffset();
  const dos = (n) => String(Math.floor(n)).padStart(2, "0");
  const hora = [date.getHours(), date.getMinutes(), date.getSeconds()].map(dos).join(":");
  return `${hoyLocal(date)}T${hora}${min >= 0 ? "+" : "-"}${dos(Math.abs(min) / 60)}:${dos(Math.abs(min) % 60)}`;
}

export function diaDeHoy(date = new Date()) {
  return ["dom", "lun", "mar", "mie", "jue", "vie", "sab"][date.getDay()];
}

export function nombreDiaPorId(diaId) {
  if (diaId === ESPORADICO) return "Esporádico";
  return TODOS_LOS_DIAS.find((d) => d.id === diaId)?.nombre || diaId;
}

/** Deja igual todas las formas de separar números: "24/ 12 / 2011", "24.12.2011", "24 12 2011" y "24 del 12 del 2011" son 24/12/2011. */
const juntarFecha = (texto) => String(texto ?? "").trim().toLowerCase().replace(/(\d)(?:\s*[/.–-]\s*|\s+(?:del?\s+)?)(?=\d)/g, "$1/");

/** "2024-03-15", "2024-03" o "2024" en partes, y al revés. Lo que no se sabe queda en null. */
export function partirFecha(fecha) {
  const m = String(fecha || "").match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/);
  return m ? { anio: Number(m[1]), mes: Number(m[2]) || null, dia: Number(m[3]) || null } : null;
}
export const escribirFecha = ({ anio, mes, dia }) => [anio, mes, mes && dia].filter(Boolean).map((n) => String(n).padStart(2, "0")).join("-");

/** "11" es 2011 y "98" es 1998. */
export const anioEntero = (a) => (a.length === 4 ? Number(a) : Number(a) + (Number(a) > new Date().getFullYear() % 100 ? 1900 : 2000));

/**
 * Las fechas de la ficha son aproximadas: alcanza con el mes o el año.
 * Devuelve "AAAA-MM" o "AAAA" si lo entiende; si no, deja el texto tal como vino ("hace mucho").
 */
export function normalizarFecha(texto, conDia = false) {
  const original = String(texto ?? "").trim();
  const t = juntarFecha(original);
  const armar = (anio, mes, dia) => (mes >= 1 && mes <= 12 ? escribirFecha({ anio, mes: Number(mes), dia: conDia && dia >= 1 && dia <= 31 ? Number(dia) : null }) : original);

  let m = t.match(/^(\d{4})$/);
  if (m) return m[1];
  m = t.match(/^(\d{4})\/(\d{1,2})(?:\/(\d{1,2}))?$/);
  if (m) return armar(m[1], m[2], m[3]);
  m = t.match(/^(?:(\d{1,2})\/)?(\d{1,2})\/(\d{4})$/) || t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2})$/);
  if (m) return armar(anioEntero(m[3]), m[2], m[1]);
  m = t.match(/^(?:(\d{1,2}) de )?([a-zñ]{3,})\.?(?: de| del)? (\d{4}|\d{2})$/);
  if (m) {
    const inicio = m[2].slice(0, 3).replace("set", "sep"); // "setiembre"
    const mes = MESES.findIndex((nombre) => nombre.startsWith(inicio));
    if (mes !== -1) return armar(anioEntero(m[3]), mes + 1, m[1]);
  }
  return original;
}

/** "2024-03" -> "mar 2024" (o "marzo de 2024" con `larga`). */
export function formatearFecha(fecha, larga = false) {
  const m = String(fecha || "").match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);
  const mes = m && MESES[Number(m[2]) - 1];
  if (!mes) return fecha || "";
  return larga ? `${m[3] ? `${Number(m[3])} de ` : ""}${mes} de ${m[1]}` : `${mes.slice(0, 3)} ${m[1]}`;
}

/** Minutos de una duración escrita como salga: "media hora", "1 hora y media", "45 min". Null si no se entiende. */
export function minutosDe(texto) {
  const t = String(texto || "").toLowerCase().trim();
  if (/^(1\/2|½|media)( hora| h)?$/.test(t)) return 30;
  const hora = t.match(/^(\d+(?:[.,]\d+)?|una|un)?\s*(?:horas?|hs?)\b\.?(.*)$/);
  if (hora) {
    const horas = /^una?$/.test(hora[1] || "una") ? 1 : Number(hora[1].replace(",", "."));
    const resto = hora[2].match(/\d+/);
    return Math.round(horas * 60) + (/media/.test(hora[2]) ? 30 : resto ? Number(resto[0]) : 0);
  }
  const minutos = t.match(/^(\d+)\s*(?:m|min|mins|minutos)?\.?$/);
  return minutos ? Number(minutos[1]) : null;
}

/** Cumpleaños escrito como salga: "14 de marzo", "14/3", "14/03/2012". Devuelve { dia, mes, anio } (anio puede ser null) o null. */
export function leerCumpleanos(texto) {
  const t = juntarFecha(texto).replace(/^primero\b/, "1");
  const anioDe = (a) => {
    const n = a ? anioEntero(a) : 0;
    return n >= 1900 && n <= new Date().getFullYear() ? n : null;
  };
  const mesDe = (nombre) => MESES.findIndex((mes) => mes.startsWith(nombre.slice(0, 3).replace("set", "sep"))) + 1;
  // Que ese día exista en ese mes (2024 es bisiesto: el 29 de febrero vale)
  const armar = (dia, mes, anio) => (mes >= 1 && dia >= 1 && new Date(2024, mes - 1, dia).getMonth() === mes - 1 ? { dia, mes, anio: anioDe(anio) } : null);

  let m = t.match(/(\d{4})\/(\d{1,2})\/(\d{1,2})/);
  if (m) return armar(Number(m[3]), Number(m[2]), m[1]);
  m = t.match(/(\d{1,2})(?:ro|°|º)?\s*(?:de\s+)?([a-zñ]{3,})\.?(?:,?\s*(?:de|del)\s+(?:a[nñ]o\s+)?(\d{4}|\d{2})\b|,?\s*(\d{4})\b)?/);
  if (m && mesDe(m[2])) return armar(Number(m[1]), mesDe(m[2]), m[3] || m[4]);
  m = t.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2})\b)?/);
  if (m) return armar(Number(m[1]), Number(m[2]), m[3]);
  m = t.match(/([a-zñ]{3,})\s+(\d{1,2})\b/); // "diciembre 24"
  return m ? armar(Number(m[2]), mesDe(m[1])) : null;
}

export function escribirCumpleanos({ dia, mes, anio }) {
  return `${dia} de ${MESES[mes - 1]}${anio ? ` de ${anio}` : ""}`;
}

/** Año en que nació quien cumple ese día y tenía esa edad en la fecha `al` (AAAA-MM-DD). */
export function anioDeNacimiento({ dia, mes }, edad, al) {
  const [anio, mesAl, diaAl] = al.split("-").map(Number);
  const yaCumplio = mes * 100 + dia <= mesAl * 100 + diaAl;
  return anio - edad - (yaCumplio ? 0 : 1);
}

export const nombreDeMes = (n) => MESES[n - 1] || "";

export function diasDesde(iso) {
  const ms = Date.now() - new Date(iso).getTime();
  return Number.isNaN(ms) ? null : Math.max(0, Math.floor(ms / 86400000));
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

export function enumerar(partes) {
  if (partes.length < 2) return partes.join("");
  return `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}`;
}

export function generarId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

export function clonar(obj) {
  return obj === null || obj === undefined ? obj : JSON.parse(JSON.stringify(obj));
}

/**
 * Arma elementos de la pantalla usando siempre nodos de texto: lo dictado nunca se interpreta como HTML.
 */
export function el(tag, attrs = null, ...hijos) {
  const node = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs || {})) {
    if (val === null || val === undefined || val === false) continue;
    if (key === "className") node.className = val;
    else if (key === "dataset") Object.assign(node.dataset, val);
    else if (key.startsWith("on")) node.addEventListener(key.slice(2).toLowerCase(), val);
    else if (key === "disabled" || key === "selected" || key === "readOnly") node[key] = Boolean(val);
    else if (key === "value") node.value = node.defaultValue = val; // Con defaultValue se sabe si después lo cambiaron
    else node.setAttribute(key, val === true ? "" : String(val));
  }
  for (const hijo of hijos.flat(Infinity)) {
    if (hijo === null || hijo === undefined || hijo === false) continue;
    node.append(hijo instanceof Node ? hijo : document.createTextNode(String(hijo)));
  }
  return node;
}

/** Botón con texto o contenido, listo para usar. */
export function boton(className, contenido, onClick, attrs = {}) {
  return el("button", { type: "button", className, onClick, ...attrs }, contenido);
}
