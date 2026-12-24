// Todo lo que la ficha sabe del Método de Batería (SIN pantalla, se prueba con `node --test`).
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
 * "Sin ver" (`nada`) vale como cualquier otra marca: la más cercana al ítem es la que manda.
 */
export function obtenerEstadoEfectivo(ref, marcasMap) {
  const directa = marcasMap.get(ref);
  if (directa) {
    return {
      estado: directa.estado || "nada",
      nota: directa.nota || "",
      fecha: directa.fecha || "",
      heredado: false,
      fuenteRef: ref
    };
  }
  return obtenerEstadoHeredado(ref, marcasMap);
}

/**
 * Lo que un ítem o grupo recibe de los niveles de arriba, sin mirar su propia marca.
 */
export function obtenerEstadoHeredado(ref, marcasMap) {
  const item = itemsByRef.get(ref);
  const mod = moduloOfRef.get(ref);
  const superiores = [];
  if (grupoOfRef.has(ref)) superiores.push(grupoOfRef.get(ref).ref);
  if (mod && ref !== refDeModulo(mod.id)) superiores.push(refDeModulo(mod.id));

  for (const refSuperior of superiores) {
    const marca = marcasMap.get(refSuperior);
    if (!marca || !marca.estado) continue;
    if (item?.desde && !(marca.fecha && marca.fecha >= item.desde)) continue;
    return {
      estado: marca.estado,
      nota: marca.nota || "",
      fecha: marca.fecha || "",
      heredado: true,
      fuenteRef: refSuperior
    };
  }

  return { estado: "nada", nota: "", fecha: "", heredado: false, fuenteRef: null };
}

/**
 * En qué columna de la ficha va un módulo del Método.
 */
export function bloqueDeModulo(modulo) {
  const porCategoria = { Fills: "breaks", Estilos: "estilos", Técnica: "tecnica" };
  return porCategoria[modulo.categoria] || "ritmos";
}

/**
 * Lo que un alumno vio de un módulo, listo para mostrar. Devuelve null si no vio nada.
 * Los números en "Sin ver" no aparecen: solo cuentan para saber si el módulo está completo.
 */
export function vistoDelModulo(mod, marcasMap) {
  const leer = (item, grupo = null) => {
    const ef = obtenerEstadoEfectivo(item.ref, marcasMap);
    // Una aclaración heredada es del módulo o de la frase entera: no se repite en cada número
    return { ref: item.ref, n: item.n, nombre: item.nombre || "", grupo, estado: ef.estado, nota: ef.heredado ? "" : ef.nota };
  };
  const activos = (items) => items.filter((it) => !it.baja);
  const resumir = (todos) => {
    const vistos = todos.filter((x) => x.estado !== "nada");
    return {
      total: todos.length,
      vistos,
      faltan: todos.filter((x) => x.estado === "nada").map((x) => x.n),
      completo: vistos.length === todos.length
    };
  };

  const grupos = mod.tipo === "grupos"
    ? mod.grupos.map((g) => ({
        grupo: g,
        nota: marcasMap.get(g.ref)?.nota || "",
        ...resumir(activos(g.items).map((it) => leer(it, g.n)))
      }))
    : null;
  const todos = grupos ? grupos.flatMap((g) => [...g.vistos, ...g.faltan.map(() => ({ estado: "nada" }))]) : activos(mod.items).map((it) => leer(it));
  const resumen = resumir(todos);
  if (resumen.vistos.length === 0) return null;

  return {
    mod,
    ...resumen,
    grupos: grupos ? grupos.filter((g) => g.vistos.length > 0) : null,
    nota: marcasMap.get(refDeModulo(mod.id))?.nota || ""
  };
}

export function nombreModuloConNumero(mod) {
  if (!mod) return "";
  return mod.num ? `Etapa ${mod.num} · ${mod.nombre}` : mod.nombre;
}

/** Enlace al ejercicio exacto en la app del Método. */
export function urlMetodoParaRef(ref) {
  const item = itemsByRef.get(ref);
  return item ? METODO_DATA.base + (item.link || item.ref) : null;
}

/** Encuentra el módulo por su id y, si la IA mandó otra cosa, por el número de etapa, el nombre o un alias. */
export function buscarModulo(texto) {
  const exacto = modulosById.get(texto);
  if (exacto) return exacto;
  const t = normalizarTexto(String(texto ?? ""));
  const numero = t.match(/^(?:(?:la|el) )?(?:(?:etapa|bloque|modulo|nivel|seccion) )?(\d+)$/);
  return [...modulosById.values()].find((m) =>
    (numero ? m.num === Number(numero[1]) : t && [m.nombre, ...(m.alias || [])].some((n) => normalizarTexto(n) === t))) || null;
}

const numeroEn = (texto) => parseInt(String(texto).replace(/\D+/g, ""), 10);

/**
 * Deja lo pedido en su forma más simple, aunque venga medio mal: "el bloque 1" de una etapa que no tiene bloques
 * es la etapa entera, y "las frases 1 y 2" son dos pedidos. Devuelve una lista.
 */
export function simplificarAccionMetodo(accion) {
  const mod = buscarModulo(accion.modulo);
  if (!mod) return [];
  const numeros = accion.numeros?.length > 0 ? accion.numeros : null;
  const partes = mod.tipo === "grupos" ? mod.grupos : mod.bloques || [];
  const cual = accion.parte ?? accion.grupo ?? accion.bloqueLista ?? null;
  const base = { ...accion, modulo: mod.id };

  // "Completo", pero con solo algunos números: valen los números
  if (accion.alcance === "modulo" && numeros && mod.items && numeros.length < mod.items.length) return [{ ...base, alcance: "ritmos" }];

  const pideParte = accion.alcance === "bloque" || accion.alcance === "grupo" || (cual !== null && !numeros && accion.alcance !== "modulo");
  if (!pideParte) return [mod.grupos && cual !== null ? { ...base, grupo: numeroEn(cual) } : base];
  if (partes.length === 0) {
    // "el bloque 1 completo, el 2 también": si la IA lo toma como el bloque 2 de adentro de la Etapa 1, que no tiene, es la Etapa 2
    const otro = mod.num && cual !== null ? buscarModulo(String(cual)) : null;
    return [{ ...base, modulo: (otro || mod).id, alcance: numeros ? "ritmos" : "modulo", grupo: null, bloqueLista: null }];
  }

  // "las frases 1, 2 y 3": los números son de las frases o de los bloques, no de los ritmos
  const elegidas = cual !== null ? [cual] : numeros || [];
  return elegidas.map((x) => (mod.tipo === "grupos"
    ? { ...base, alcance: "grupo", grupo: numeroEn(x), numeros: null }
    : { ...base, alcance: "bloque", bloqueLista: String(x), grupo: null, numeros: null }));
}

/**
 * Resuelve y valida una acción `metodo`, dictada o hecha a mano,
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
    if (!q || !bloqueObj) {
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
