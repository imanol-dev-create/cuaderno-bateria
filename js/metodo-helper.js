// Motor puro del Mapa de Materia Prima / Método de Batería (sin DOM, testeable en Node).
// Maneja búsquedas por ref estable, herencia en 3 niveles, excepciones, regla `desde` y links al Método.

import { METODO_DATA } from "../data/metodo-etapas.js";
import { normalizarTexto } from "./utils.js";

export const modulosById = new Map();
export const itemsByRef = new Map();
export const gruposByRef = new Map();
export const moduloOfRef = new Map();
export const grupoOfRef = new Map();

for (const mod of METODO_DATA.modulos) {
  modulosById.set(mod.id, mod);
  const modRef = `modulo-${mod.id}`;
  moduloOfRef.set(modRef, mod);

  if (mod.tipo === "lista") {
    for (const item of mod.items) {
      itemsByRef.set(item.ref, item);
      moduloOfRef.set(item.ref, mod);
    }
  } else if (mod.tipo === "grupos") {
    for (const grupo of mod.grupos) {
      gruposByRef.set(grupo.ref, grupo);
      moduloOfRef.set(grupo.ref, mod);
      for (const item of grupo.items) {
        itemsByRef.set(item.ref, item);
        moduloOfRef.set(item.ref, mod);
        grupoOfRef.set(item.ref, grupo);
      }
    }
  }
}

export function refDeModulo(moduloId) {
  return `modulo-${moduloId}`;
}

export function esRefValidaEnMapa(ref) {
  if (typeof ref !== "string") return false;
  if (ref.startsWith("extra-")) return true;
  return itemsByRef.has(ref) || gruposByRef.has(ref) || moduloOfRef.has(ref);
}

/**
 * Devuelve todos los refs de ítems y grupos contenidos dentro de un módulo o grupo,
 * para limpiar marcas sueltas antes de aplicar una marca entera + excepciones.
 */
export function refsInternasDeModulo(moduloId) {
  const mod = modulosById.get(moduloId);
  if (!mod) return [];
  const refs = [];
  if (mod.tipo === "lista") {
    for (const it of mod.items) refs.push(it.ref);
  } else if (mod.tipo === "grupos") {
    for (const g of mod.grupos) {
      refs.push(g.ref);
      for (const it of g.items) refs.push(it.ref);
    }
  }
  return refs;
}

export function refsInternasDeGrupo(grupoRef) {
  const grupo = gruposByRef.get(grupoRef);
  if (!grupo) return [];
  return grupo.items.map((it) => it.ref);
}

/**
 * Herencia de estado en 3 niveles (item > grupo > módulo > gris),
 * respetando la regla `desde`: si un ítem nuevo se agregó después de la fecha
 * en que se marcó el módulo/grupo entero, NO queda cubierto por esa marca.
 */
export function obtenerEstadoEfectivo(itemRef, marcasMap) {
  const item = itemsByRef.get(itemRef);
  const mod = moduloOfRef.get(itemRef);
  const grupo = grupoOfRef.get(itemRef);

  const directa = marcasMap.get(itemRef);
  if (directa) {
    return {
      estado: directa.estado || "nada",
      nota: directa.nota || "",
      fecha: directa.fecha || "",
      heredado: false,
      fuenteRef: itemRef
    };
  }

  if (grupo) {
    const mGrupo = marcasMap.get(grupo.ref);
    if (mGrupo && mGrupo.estado && mGrupo.estado !== "nada") {
      if (!item?.desde || (mGrupo.fecha && mGrupo.fecha >= item.desde)) {
        return {
          estado: mGrupo.estado,
          nota: mGrupo.nota || "",
          fecha: mGrupo.fecha || "",
          heredado: true,
          fuenteRef: grupo.ref
        };
      }
    }
  }

  if (mod) {
    const mMod = marcasMap.get(refDeModulo(mod.id));
    if (mMod && mMod.estado && mMod.estado !== "nada") {
      if (!item?.desde || (mMod.fecha && mMod.fecha >= item.desde)) {
        return {
          estado: mMod.estado,
          nota: mMod.nota || "",
          fecha: mMod.fecha || "",
          heredado: true,
          fuenteRef: refDeModulo(mod.id)
        };
      }
    }
  }

  return { estado: "nada", nota: "", fecha: "", heredado: false, fuenteRef: null };
}

export function contarProgresoGrupo(modulo, grupo, marcasMap) {
  let bien = 0;
  let proceso = 0;
  let nada = 0;
  const activos = grupo.items.filter((it) => !it.baja);
  for (const it of activos) {
    const ef = obtenerEstadoEfectivo(it.ref, marcasMap);
    if (ef.estado === "bien") bien++;
    else if (ef.estado === "proceso") proceso++;
    else nada++;
  }
  const total = activos.length;
  return { total, bien, proceso, nada, todoBien: total > 0 && bien === total };
}

export function contarProgresoModulo(modulo, marcasMap) {
  let bien = 0;
  let proceso = 0;
  let nada = 0;
  let total = 0;

  if (modulo.tipo === "lista") {
    for (const it of modulo.items) {
      if (it.baja) continue;
      total++;
      const ef = obtenerEstadoEfectivo(it.ref, marcasMap);
      if (ef.estado === "bien") bien++;
      else if (ef.estado === "proceso") proceso++;
      else nada++;
    }
  } else if (modulo.tipo === "grupos") {
    for (const g of modulo.grupos) {
      const r = contarProgresoGrupo(modulo, g, marcasMap);
      total += r.total;
      bien += r.bien;
      proceso += r.proceso;
      nada += r.nada;
    }
  }

  return { total, bien, proceso, nada, todoBien: total > 0 && bien === total };
}

/**
 * Devuelve todos los ítems en estado "proceso" (incluyendo marcas directas y extras)
 * para el resumen superior del Mapa de Materia Prima.
 */
export function listarEnProceso(marcasMap) {
  const lista = [];
  for (const [ref, marca] of marcasMap.entries()) {
    if (marca.estado !== "proceso") continue;
    lista.push({
      ref,
      etiqueta: ref.startsWith("extra-") ? (marca.titulo || "Extra") : etiquetaLegibleRef(ref),
      nota: marca.nota || "",
      fecha: marca.fecha || "",
      esExtra: ref.startsWith("extra-"),
      urlMetodo: ref.startsWith("extra-") ? null : urlMetodoParaRef(ref)
    });
  }
  return lista;
}

/**
 * Determina en qué tarjeta de la clase de hoy cae un módulo del Método.
 */
export function bloqueClaseParaModulo(modulo) {
  if (!modulo) return "ritmos";
  if (modulo.categoria === "Fills") return "breaks";
  if (modulo.categoria === "Técnica") return "tecnica";
  return "ritmos";
}

export function nombreModuloConNumero(mod) {
  if (!mod) return "";
  return mod.num ? `Etapa ${mod.num} · ${mod.nombre}` : mod.nombre;
}

export function bloqueDeItemEnLista(mod, n) {
  if (!mod?.bloques) return null;
  return mod.bloques.find((b) => n >= b.desde && n <= b.hasta) || null;
}

/**
 * Texto legible completo de cualquier referencia (para historial de clases, confirmación y mapa).
 */
export function etiquetaLegibleRef(ref) {
  if (typeof ref !== "string") return "Referencia desconocida";
  if (ref.startsWith("modulo-")) {
    const modId = ref.slice("modulo-".length);
    const mod = modulosById.get(modId);
    if (!mod) return `No está en el mapa (${ref})`;
    return `${nombreModuloConNumero(mod)} (completo)`;
  }

  const grupo = gruposByRef.get(ref);
  if (grupo) {
    const mod = moduloOfRef.get(ref);
    return `${nombreModuloConNumero(mod)} · ${grupo.nombre} (completo)`;
  }

  const item = itemsByRef.get(ref);
  if (!item) return `No está en el mapa (${ref})`;
  const mod = moduloOfRef.get(ref);
  const g = grupoOfRef.get(ref);
  const capUnidad = mod.unidad ? mod.unidad.charAt(0).toUpperCase() + mod.unidad.slice(1) : "Ítem";

  if (g) {
    return `${nombreModuloConNumero(mod)} · ${g.nombre}, ${capUnidad} ${item.n}`;
  }
  if (item.nombre) {
    const bloque = mod.id === "fills" ? bloqueDeItemEnLista(mod, item.n) : null;
    const prefBloque = bloque ? ` (${bloque.nombre})` : "";
    const sufDetalle = item.detalle ? ` [${item.detalle}]` : "";
    return `${nombreModuloConNumero(mod)} · ${item.n}. ${item.nombre}${prefBloque}${sufDetalle}`;
  }
  return `${nombreModuloConNumero(mod)} · ${capUnidad} ${item.n}`;
}

/**
 * Arma el enlace exacto al ejercicio en https://imanol-dev-create.github.io/metodo-bateria/#...
 */
export function urlMetodoParaRef(ref) {
  if (typeof ref !== "string" || ref.startsWith("extra-")) return null;
  const base = METODO_DATA.base;

  if (ref.startsWith("modulo-")) {
    const mod = modulosById.get(ref.slice("modulo-".length));
    if (!mod) return null;
    if (mod.tipo === "lista" && mod.items[0]) {
      return base + (mod.items[0].link || mod.items[0].ref);
    }
    if (mod.tipo === "grupos" && mod.grupos[0]?.items[0]) {
      return base + mod.grupos[0].items[0].ref;
    }
    return null;
  }

  const grupo = gruposByRef.get(ref);
  if (grupo) {
    return base + `${grupo.ref}r1`;
  }

  const item = itemsByRef.get(ref);
  if (!item) return null;
  return base + (item.link || item.ref);
}

/**
 * Resuelve y valida una acción `marcarMetodo` proveniente de Gemini o de la UI
 * usando únicamente IDs reales de METODO_DATA.
 */
export function resolverAccionMetodo(accion) {
  const mod = modulosById.get(accion.modulo);
  if (!mod) {
    return { ok: false, error: `Módulo desconocido: "${accion.modulo}"` };
  }

  const estado = accion.estado;
  if (!["bien", "proceso", "nada"].includes(estado)) {
    return { ok: false, error: `Estado inválido: "${estado}"` };
  }

  const nota = typeof accion.nota === "string" ? accion.nota.trim() : "";
  const menos = Array.isArray(accion.menos) ? [...new Set(accion.menos.map(Number))] : [];
  const menosEstado = ["bien", "proceso", "nada"].includes(accion.menosEstado) ? accion.menosEstado : "nada";
  const menosNota = typeof accion.menosNota === "string" ? accion.menosNota.trim() : "";
  const alcance = accion.alcance || "ritmos";

  // 1) Módulo completo
  if (alcance === "modulo") {
    const excepciones = [];
    for (const num of menos) {
      if (mod.tipo === "lista") {
        const it = mod.items.find((x) => x.n === num && !x.baja);
        if (!it) return { ok: false, error: `El número ${num} no existe en ${nombreModuloConNumero(mod)}` };
        excepciones.push({ ref: it.ref, estado: menosEstado, nota: menosNota });
      } else {
        // En módulos con grupos, `menos` refiere a número de grupo (frase/bloque)
        const gr = mod.grupos.find((x) => x.n === num);
        if (!gr) return { ok: false, error: `El grupo ${num} no existe en ${nombreModuloConNumero(mod)}` };
        excepciones.push({ ref: gr.ref, estado: menosEstado, nota: menosNota });
      }
    }
    return {
      ok: true,
      modulo: mod,
      limpiarRefs: refsInternasDeModulo(mod.id),
      marcas: [
        { ref: refDeModulo(mod.id), estado, nota },
        ...excepciones
      ]
    };
  }

  // 2) Grupo entero (Etapas 9 y 10)
  if (alcance === "grupo") {
    if (mod.tipo !== "grupos") {
      return { ok: false, error: `${nombreModuloConNumero(mod)} no tiene frases/bloques agrupados` };
    }
    const gr = mod.grupos.find((x) => x.n === Number(accion.grupo));
    if (!gr) {
      return { ok: false, error: `No existe ${mod.unidadGrupo} ${accion.grupo} en ${nombreModuloConNumero(mod)}` };
    }
    const excepciones = [];
    for (const num of menos) {
      const it = gr.items.find((x) => x.n === num && !x.baja);
      if (!it) return { ok: false, error: `El ritmo ${num} no existe en ${gr.nombre} de ${nombreModuloConNumero(mod)}` };
      excepciones.push({ ref: it.ref, estado: menosEstado, nota: menosNota });
    }
    return {
      ok: true,
      modulo: mod,
      limpiarRefs: refsInternasDeGrupo(gr.ref),
      marcas: [
        { ref: gr.ref, estado, nota },
        ...excepciones
      ]
    };
  }

  // 3) Bloque de una lista (atajo -> guarda marca por cada ítem del tramo)
  if (alcance === "bloque") {
    if (mod.tipo === "grupos") {
      // Si el modelo usó alcance "bloque" para Etapa 10 (que usa grupos), redirigimos limpio
      return resolverAccionMetodo({ ...accion, alcance: "grupo", grupo: accion.grupo || parseInt(accion.bloqueLista, 10) });
    }
    if (!mod.bloques || mod.bloques.length === 0) {
      return { ok: false, error: `${nombreModuloConNumero(mod)} no tiene bloques definidos` };
    }
    const q = normalizarTexto(String(accion.bloqueLista ?? accion.grupo ?? ""));
    let bloqueObj = null;
    const numBloque = parseInt(q.replace(/bloque/g, "").trim(), 10);
    if (!Number.isNaN(numBloque) && numBloque >= 1 && numBloque <= mod.bloques.length && /^\d+$/.test(q.replace(/bloque/g, "").trim())) {
      bloqueObj = mod.bloques[numBloque - 1];
    } else {
      bloqueObj = mod.bloques.find((b) => normalizarTexto(b.nombre).includes(q) || q.includes(normalizarTexto(b.nombre)));
    }
    if (!bloqueObj) {
      return { ok: false, error: `No encontré el bloque "${accion.bloqueLista}" en ${nombreModuloConNumero(mod)}` };
    }
    const marcas = [];
    for (const it of mod.items) {
      if (it.baja) continue;
      if (it.n < bloqueObj.desde || it.n > bloqueObj.hasta) continue;
      if (menos.includes(it.n)) {
        marcas.push({ ref: it.ref, estado: menosEstado, nota: menosNota });
      } else {
        marcas.push({ ref: it.ref, estado, nota });
      }
    }
    return { ok: true, modulo: mod, limpiarRefs: [], marcas };
  }

  // 4) Ítems específicos ("ritmos")
  const nums = Array.isArray(accion.numeros) ? [...new Set(accion.numeros.map(Number))] : [];
  if (nums.length === 0) {
    return { ok: false, error: `Faltan los números de ${mod.unidad} en ${nombreModuloConNumero(mod)}` };
  }

  const marcas = [];
  if (mod.tipo === "grupos") {
    const gr = mod.grupos.find((x) => x.n === Number(accion.grupo));
    if (!gr) {
      return { ok: false, error: `Para ${nombreModuloConNumero(mod)} hace falta indicar ${mod.unidadGrupo} (1 a ${mod.grupos.length})` };
    }
    for (const num of nums) {
      const it = gr.items.find((x) => x.n === num && !x.baja);
      if (!it) {
        return { ok: false, error: `El ${mod.unidad} ${num} no existe en ${gr.nombre} de ${nombreModuloConNumero(mod)} (van del 1 al ${gr.items.length})` };
      }
      marcas.push({ ref: it.ref, estado, nota });
    }
  } else {
    for (const num of nums) {
      const it = mod.items.find((x) => x.n === num && !x.baja);
      if (!it) {
        return { ok: false, error: `El ${mod.unidad} ${num} no existe en ${nombreModuloConNumero(mod)} (van del 1 al ${mod.items.length})` };
      }
      marcas.push({ ref: it.ref, estado, nota });
    }
  }

  return { ok: true, modulo: mod, limpiarRefs: [], marcas };
}

/**
 * Genera el resumen compacto del Método para enviarle a Gemini en el system prompt
 * (una línea por módulo + nombres solo donde existen).
 */
export function generarResumenParaIA() {
  const lineas = [];
  for (const mod of METODO_DATA.modulos) {
    const pref = mod.num ? `Etapa ${mod.num}` : mod.categoria;
    const aliases = (mod.alias || []).join(", ");
    if (mod.tipo === "grupos") {
      lineas.push(`- id="${mod.id}" | ${pref}: ${mod.nombre} | ${mod.grupos.length} ${mod.unidadGrupo}s × 8 ${mod.unidad}s (1..8) | alias: ${aliases}`);
    } else {
      const bloquesTxt = mod.bloques
        ? " | bloques: " + mod.bloques.map((b, idx) => `${idx + 1}:${b.nombre}(${b.desde}-${b.hasta})`).join(", ")
        : "";
      const conNombre = mod.items.filter((i) => i.nombre);
      let nombresTxt = "";
      if (conNombre.length > 0) {
        nombresTxt = " | ítems: " + conNombre.map((i) => `${i.n}=${i.nombre}${i.detalle ? `[${i.detalle}]` : ""}`).join("; ");
      }
      lineas.push(`- id="${mod.id}" | ${pref}: ${mod.nombre} | ${mod.items.length} ${mod.unidad}s (1..${mod.items.length})${bloquesTxt} | alias: ${aliases}${nombresTxt}`);
    }
  }
  return lineas.join("\n");
}
