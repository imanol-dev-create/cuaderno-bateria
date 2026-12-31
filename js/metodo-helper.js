// Todo lo que la ficha sabe del Método de Batería (SIN pantalla, se prueba con `node --test`).
// Maneja búsquedas por ref estable, herencia en 3 niveles, excepciones, regla `desde` y links al Método.

import { METODO_DATA } from "../data/metodo-etapas.js";
import { normalizarTexto } from "./utils.js";

/**
 * Cada ostinato se toca con los mismos ritmos: los de las Etapas 2 a 6, numerados de corrido (1 a 78) como en el Método.
 * El ref es el de su link: `sil3-r67` es el r67 con "Silencio en la 3ª". Los bloques dicen de qué etapa viene cada uno.
 */
function desplegarOstinatos(mod) {
  const ritmos = mod.ritmosDeCadaOstinato;
  const etapas = METODO_DATA.modulos.filter((m) => m.items?.some((it) => ritmos.includes(it.ref)));
  const deBaja = new Map(etapas.flatMap((m) => m.items).filter((it) => it.baja).map((it) => [it.ref, { baja: it.baja }]));
  mod.grupos = mod.items.map(({ ref, n, nombre }) => ({
    ref, n, nombre, items: ritmos.map((r, i) => ({ ref: `${ref.replace("ostinato-", "")}-${r}`, n: i + 1, ...deBaja.get(r) }))
  }));
  mod.bloques = etapas.map((m) => {
    const lugares = m.items.map((it) => ritmos.indexOf(it.ref)).filter((i) => i >= 0);
    return { nombre: m.nombre, desde: Math.min(...lugares) + 1, hasta: Math.max(...lugares) + 1 };
  });
  Object.assign(mod, { tipo: "grupos", unidad: "ritmo", unidadGrupo: "ostinato" });
  delete mod.items;
}
desplegarOstinatos(METODO_DATA.modulos.find((m) => m.ritmosDeCadaOstinato));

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

/** Los ejercicios que siguen en el Método. Los que se borraron quedan en la lista con `baja` (la fecha), para poder avisar. */
export const activos = (items) => items.filter((it) => !it.baja);

/**
 * Devuelve todos los refs de ítems y grupos contenidos dentro de un módulo o grupo,
 * para limpiar marcas sueltas antes de aplicar una marca entera + excepciones.
 */
export function refsInternasDeModulo(moduloId) {
  const mod = modulosById.get(moduloId);
  if (!mod) return [];
  const refs = [];
  if (mod.tipo === "lista") {
    for (const it of activos(mod.items)) refs.push(it.ref);
  } else if (mod.tipo === "grupos") {
    for (const g of mod.grupos) {
      refs.push(g.ref);
      for (const it of activos(g.items)) refs.push(it.ref);
    }
  }
  return refs;
}

export function refsInternasDeGrupo(grupoRef) {
  const grupo = gruposByRef.get(grupoRef);
  if (!grupo) return [];
  return activos(grupo.items).map((it) => it.ref);
}

/**
 * Herencia de estado en 3 niveles (item > grupo > módulo > gris),
 * respetando la regla `desde`: si un ítem nuevo se agregó después de la fecha
 * en que se marcó el módulo/grupo entero, NO queda cubierto por esa marca.
 * Al revés con `baja`: solo lo cubre una marca de cuando el ejercicio todavía existía.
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
    if (item?.baja && marca.fecha >= item.baja) continue;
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

/** Hasta dónde llegó en un módulo con grupos. Los que van "aparte" en el Método no cuentan, salvo que solo haya visto de esos. */
export function ultimoGrupo(grupos) {
  return grupos.findLast((g) => !g.grupo.aparte) || grupos.at(-1);
}

/** Junta los números seguidos que le salen: "1 a 18". Es para los ostinatos, que llegan a 78. */
export function enTramos(vistos) {
  const tramos = [];
  for (const v of vistos) {
    const ultimo = tramos.at(-1);
    const sigue = ultimo && [v, ultimo.at(-1)].every((x) => x.estado === "bien" && !x.nota) && ultimo.at(-1).n === v.n - 1;
    if (sigue) ultimo.push(v);
    else tramos.push([v]);
  }
  return tramos.flatMap((t) => (t.length < 4 ? t : [{ ...t[0], n: `${t[0].n} a ${t.at(-1).n}` }]));
}

/** Lo que un alumno tenía marcado y se borró del Método: [{ ref, nombre }]. */
export function retiradosDelMetodo(marcasMap) {
  const deBaja = [...itemsByRef.values()]
    .filter((it) => it.baja && obtenerEstadoEfectivo(it.ref, marcasMap).estado !== "nada")
    .map((it) => {
      const mod = moduloOfRef.get(it.ref);
      return { ref: it.ref, nombre: [mod.nombre, grupoOfRef.get(it.ref)?.nombre, `${mod.unidad} ${it.n}`].filter(Boolean).join(", ") + (it.nombre ? ` (${it.nombre})` : "") };
    });
  // Por si alguno se sacó de la lista sin ponerle `baja`
  const sueltas = [...marcasMap.values()]
    .filter((m) => m.estado !== "nada" && !m.ref.startsWith("extra-") && !moduloOfRef.has(m.ref))
    .map((m) => ({ ref: m.ref, nombre: "un ejercicio que se borró" }));
  return [...deBaja, ...sueltas];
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

/**
 * Un link del Método pegado en un texto (un ritmo del creador, una secuencia…): { nombre, link }, o null si no hay ninguno.
 * El código del ritmo va entero, tal cual se copió. La dirección es siempre la del Método, aunque el texto diga otra.
 */
export function leerLinkDelMetodo(texto) {
  const link = texto.match(/\S*\/metodo-bateria\/\S*#(\S+)/) || texto.match(/#(crear-\S+)/);
  if (!link) return null;
  let suyo = ""; // El creador pone el nombre al final: ~Rock_con_fill
  try {
    suyo = decodeURIComponent((link[1].split("~")[1] || "").replaceAll("_", " ")).trim();
  } catch { /* Un nombre cortado o mal copiado: el link sirve igual */ }
  const escrito = texto.replace(link[0], " ").replace(/\s+/g, " ").trim();
  return { nombre: escrito || suyo || (link[1].startsWith("crear-") ? "Ritmo del creador" : "Ritmo del Método"), link: METODO_DATA.base + link[1] };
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

  // 3) Un bloque de adentro: guarda una marca por cada ejercicio
  if (alcance === "bloque") {
    const bloque = mod.bloques?.[accion.bloqueLista - 1];
    const lista = mod.tipo === "grupos" ? mod.grupos.find((g) => g.n === accion.grupo) : mod;
    if (!bloque || !lista) return { ok: false, error: `No existe el bloque ${accion.bloqueLista} en ${nombreModuloConNumero(mod)}` };
    const refs = activos(lista.items).filter((it) => it.n >= bloque.desde && it.n <= bloque.hasta).map((it) => it.ref);
    return { ok: true, modulo: mod, limpiarRefs: refs, marcas: refs.map((ref) => ({ ref, estado, nota })) };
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
      const deGrupo = (g) => {
        const nombres = activos(g.items).filter((i) => i.nombre).map((i) => `${i.n}=${i.nombre}`).join("; ");
        return `${g.n}:${g.nombre}(1..${activos(g.items).length})${nombres && ` [${nombres}]`}`;
      };
      const deEtapas = mod.bloques ? ` | en cada ${mod.unidadGrupo}: ${mod.bloques.map((b) => `${b.nombre}(${b.desde}-${b.hasta})`).join(", ")}` : "";
      lineas.push(`- id="${mod.id}" | ${pref}: ${mod.nombre} | ${mod.grupos.length} ${mod.unidadGrupo}s con sus ${mod.unidad}s: ${mod.grupos.map(deGrupo).join(", ")}${deEtapas} | alias: ${aliases}`);
    } else {
      const bloquesTxt = mod.bloques
        ? " | bloques: " + mod.bloques.map((b, idx) => `${idx + 1}:${b.nombre}(${b.desde}-${b.hasta})`).join(", ")
        : "";
      const conNombre = activos(mod.items).filter((i) => i.nombre);
      let nombresTxt = "";
      if (conNombre.length > 0) {
        nombresTxt = " | ítems: " + conNombre.map((i) => `${i.n}=${i.nombre}${i.detalle ? `[${i.detalle}]` : ""}`).join("; ");
      }
      lineas.push(`- id="${mod.id}" | ${pref}: ${mod.nombre} | ${activos(mod.items).length} ${mod.unidad}s (1..${activos(mod.items).length})${bloquesTxt} | alias: ${aliases}${nombresTxt}`);
    }
  }
  return lineas.join("\n");
}
