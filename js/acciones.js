// Única vía de escritura del cuaderno (SIN DOM — 100% testeable con `node --test`).
// Valida cada lote todo-o-nada, resuelve IDs cortos y referencias del Método, calcula
// canciones nuevas y bajas de pedidos, genera vista previa humana y mantiene Deshacer de 1 nivel.

import { ACCIONES_VALIDAS } from "../data/reglas-ia.js";
import {
  bloqueClaseParaModulo,
  etiquetaLegibleRef,
  nombreModuloConNumero,
  obtenerEstadoEfectivo,
  obtenerEstadoHeredado,
  resolverAccionMetodo
} from "./metodo-helper.js";
import {
  ahoraLocalISO,
  esFechaValidaYYYYMMDD,
  formatearFechaCorta,
  generarId,
  hoyLocal,
  nombreDiaPorId,
  normalizarTexto
} from "./utils.js";

const BLOQUES_CLASE_VALIDOS = ["actividades", "repertorio", "ritmos", "breaks", "tecnica"];
const DIAS_VALIDOS = ["lun", "mar", "mie", "jue", "vie", "esporadico"];

let ultimoUndo = null;

export function hayUndoDisponible() {
  return Boolean(ultimoUndo);
}

export function descripcionUltimoUndo() {
  return ultimoUndo ? ultimoUndo.resumen : "";
}

export function limpiarUndo() {
  ultimoUndo = null;
}

/**
 * Calcula el repertorio completo y ordenado de un alumno a partir de sus clases + repertorioPrevio.
 * El repertorio nunca se guarda duplicado: siempre se calcula.
 */
export function calcularRepertorioAlumno(alumno, clasesAlumno, cancionesMap) {
  const porCancion = new Map(); // cancionId -> { cancionId, titulo, artista, primeraFecha, ultimaFecha, veces, previo }

  const prevIds = Array.isArray(alumno?.ficha?.repertorioPrevio) ? alumno.ficha.repertorioPrevio : [];
  for (const cid of prevIds) {
    const song = cancionesMap.get(cid);
    const titulo = song ? song.titulo : cid;
    porCancion.set(cid, {
      cancionId: cid,
      titulo,
      artista: song?.artista || "",
      primeraFecha: null,
      ultimaFecha: null,
      veces: 0,
      previo: true
    });
  }

  const ordenadas = [...clasesAlumno].sort((a, b) => a.fecha.localeCompare(b.fecha));
  for (const cl of ordenadas) {
    for (const it of cl.items || []) {
      if (it.bloque !== "repertorio") continue;
      const cid = it.cancionId || `txt::${normalizarTexto(it.texto || "")}`;
      const song = it.cancionId ? cancionesMap.get(it.cancionId) : null;
      const actual = porCancion.get(cid);
      if (!actual) {
        porCancion.set(cid, {
          cancionId: it.cancionId || null,
          titulo: song?.titulo || it.texto || "(Sin título)",
          artista: song?.artista || "",
          primeraFecha: cl.fecha,
          ultimaFecha: cl.fecha,
          veces: 1,
          previo: false
        });
      } else {
        if (!actual.primeraFecha) actual.primeraFecha = cl.fecha;
        actual.ultimaFecha = cl.fecha;
        actual.veces += 1;
      }
    }
  }

  return [...porCancion.values()].sort((a, b) => a.titulo.localeCompare(b.titulo, "es"));
}

/**
 * Determina si una canción es NUEVA para un alumno (no aparece en clases anteriores ni en repertorioPrevio).
 */
export function esCancionNuevaParaAlumno(cancionId, tituloNorm, alumno, clasesAlumno, fechaObjetivo) {
  const prev = Array.isArray(alumno?.ficha?.repertorioPrevio) ? alumno.ficha.repertorioPrevio : [];
  if (cancionId && prev.includes(cancionId)) return false;

  for (const cl of clasesAlumno) {
    if (cl.fecha >= fechaObjetivo) continue;
    for (const it of cl.items || []) {
      if (it.bloque !== "repertorio") continue;
      if (cancionId && it.cancionId === cancionId) return false;
      if (tituloNorm && normalizarTexto(it.texto || "") === tituloNorm) return false;
    }
  }
  return true;
}

export function buscarCancionEnCatalogo(titulo, canciones) {
  const norm = normalizarTexto(titulo);
  if (!norm) return null;
  for (const c of canciones) {
    if (c.tituloNorm === norm) return c;
    if (Array.isArray(c.alias) && c.alias.some((al) => normalizarTexto(al) === norm)) {
      return c;
    }
  }
  return null;
}

function crearClaseVacia(alumnoId, fecha, ahora) {
  return {
    id: generarId(),
    alumnoId,
    fecha,
    creadoEn: ahora,
    modificadoEn: ahora,
    items: [],
    proximaClase: "",
    notasPendientes: [],
    fotoIds: []
  };
}

function clonar(obj) {
  return obj === null || obj === undefined ? obj : JSON.parse(JSON.stringify(obj));
}

/**
 * Compara dos registros por su contenido, sin importar el orden de los campos ni la hora de guardado.
 */
function mismoContenido(a, b) {
  const ordenar = (v) => {
    if (Array.isArray(v)) return v.map(ordenar);
    if (!v || typeof v !== "object") return v;
    return Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordenar(v[k])]));
  };
  const texto = (registro) => JSON.stringify(ordenar({ ...registro, modificadoEn: "" }));
  return texto(a) === texto(b);
}

/**
 * Valida y prepara un lote de acciones (todo o nada) SIN escribir todavía en la base.
 * Devuelve un `plan` con las operaciones exactas y un `resumenHumano` para la vista "Entendí esto → Confirmar".
 *
 * Todo va a `alumnoActivoId`, salvo que el mismo lote cree o abra a otro alumno (lo que sigue es de ese)
 * o que una acción traiga su propio `alumnoId`. Con `notaPendienteId`, el plan también saca esa nota.
 */
export function previsualizarLote(accionesCrudas, ctx) {
  const {
    estado,         // { alumnos, clases, marcas, canciones, pedidos }
    alumnoActivoId,
    fechaHoy = hoyLocal(),
    tablasCortas = { alumnos: {}, items: {}, canciones: {}, pedidos: {} },
    notaPendienteId = null
  } = ctx;

  if (!Array.isArray(accionesCrudas) || accionesCrudas.length === 0) {
    return { ok: false, error: "No hubo acciones para aplicar." };
  }

  const alumnosMap = new Map(estado.alumnos.map((a) => [a.id, clonar(a)]));
  const clasesMap = new Map(estado.clases.map((c) => [c.id, clonar(c)]));
  const marcasMapGlobal = new Map(estado.marcas.map((m) => [m.key, clonar(m)]));
  const cancionesMap = new Map(estado.canciones.map((s) => [s.id, clonar(s)]));
  const pedidosMap = new Map(estado.pedidos.map((p) => [p.id, clonar(p)]));

  // Seguimiento de registros tocados (para armar ops atómicas + snapshot exacto de Deshacer)
  const tocados = {
    alumnos: new Map(),   // id -> { op: "put" | "delete", value }
    clases: new Map(),
    marcas: new Map(),
    canciones: new Map(),
    pedidos: new Map()
  };

  const ahora = ahoraLocalISO();
  const renglones = []; // { texto, alumnoId } de la vista previa
  let borradosDeClase = 0;
  let navegacion = null;
  let volverAHoy = false;
  let alumnoDestinoId = alumnoActivoId; // Cambia si el lote crea o abre a otro alumno
  const creadosEnLote = new Map(); // nombre o código que usó la IA -> id de un alumno creado en este lote

  const resolverAlumno = (rawId) => {
    const id = rawId ? tablasCortas.alumnos?.[rawId] || creadosEnLote.get(normalizarTexto(String(rawId))) || rawId : alumnoDestinoId;
    return alumnosMap.get(id) || null;
  };

  const resolverCancionId = (rawId) => {
    if (!rawId) return null;
    if (tablasCortas.canciones && tablasCortas.canciones[rawId]) return tablasCortas.canciones[rawId];
    if (cancionesMap.has(rawId)) return rawId;
    return null;
  };

  const resolverPedidoId = (rawId) => {
    if (!rawId) return null;
    if (tablasCortas.pedidos && tablasCortas.pedidos[rawId]) return tablasCortas.pedidos[rawId];
    if (pedidosMap.has(rawId)) return rawId;
    return null;
  };

  const resolverItem = (rawId, alumnoId) => {
    if (!rawId) return null;
    const realId = (tablasCortas.items && tablasCortas.items[rawId]) || rawId;
    for (const cl of clasesMap.values()) {
      if (cl.alumnoId !== alumnoId) continue;
      const idx = (cl.items || []).findIndex((i) => i.id === realId);
      if (idx !== -1) return { clase: cl, idx, item: cl.items[idx] };
    }
    return null;
  };

  const obtenerOCrearClase = (alumnoId, fecha) => {
    for (const cl of clasesMap.values()) {
      if (cl.alumnoId === alumnoId && cl.fecha === fecha) return cl;
    }
    const nueva = crearClaseVacia(alumnoId, fecha, ahora);
    clasesMap.set(nueva.id, nueva);
    return nueva;
  };

  const marcasDeAlumnoMap = (alumnoId) => {
    const map = new Map();
    for (const m of marcasMapGlobal.values()) {
      if (m.alumnoId === alumnoId) map.set(m.ref, m);
    }
    return map;
  };

  const validarFechaNoFutura = (fecha) => {
    if (!fecha) return { ok: true, fecha: fechaHoy };
    if (!esFechaValidaYYYYMMDD(fecha)) {
      return { ok: false, error: `Fecha inválida: "${fecha}"` };
    }
    if (fecha > fechaHoy) {
      return { ok: false, error: `No se pueden anotar clases en una fecha futura (${fecha}).` };
    }
    return { ok: true, fecha };
  };

  const asegurarCancion = (cancionIdRaw, tituloRaw, artistaRaw = "") => {
    if (cancionIdRaw) {
      const realCid = resolverCancionId(cancionIdRaw);
      if (!realCid) return { ok: false, error: `ID de canción inexistente: "${cancionIdRaw}"` };
      return { ok: true, cancion: cancionesMap.get(realCid), nuevaEnCatalogo: false };
    }
    const titulo = String(tituloRaw || "").trim();
    if (!titulo) return { ok: false, error: "Falta el título de la canción." };
    const existente = buscarCancionEnCatalogo(titulo, [...cancionesMap.values()]);
    if (existente) return { ok: true, cancion: existente, nuevaEnCatalogo: false };

    const nueva = {
      id: generarId(),
      titulo,
      artista: String(artistaRaw || "").trim(),
      alias: [],
      tituloNorm: normalizarTexto(titulo),
      origen: "profesor",
      creadoEn: ahora,
      modificadoEn: ahora
    };
    cancionesMap.set(nueva.id, nueva);
    tocados.canciones.set(nueva.id, { op: "put", value: nueva });
    return { ok: true, cancion: nueva, nuevaEnCatalogo: true };
  };

  // --- Validación y simulación acción por acción ---
  for (const acc of accionesCrudas) {
    if (!acc || typeof acc !== "object" || !ACCIONES_VALIDAS.includes(acc.tipo)) {
      return { ok: false, error: `Acción desconocida o inválida: "${acc?.tipo}"` };
    }

    // De quién es esta acción. Si nombra a un alumno que no existe, se frena todo el lote
    const al = resolverAlumno(acc.alumnoId);
    const aid = al ? al.id : null;
    if (acc.alumnoId && !al && acc.tipo !== "crearAlumno") {
      return { ok: false, error: `No encontré al alumno "${acc.alumnoId}".` };
    }
    const anotar = (texto, alumnoId = aid) => renglones.push({ texto, alumnoId });

    switch (acc.tipo) {
      case "abrirAlumno": {
        if (!al) return { ok: false, error: "No entendí a qué alumno abrir." };
        navegacion = { tipo: "abrirAlumno", alumnoId: aid };
        alumnoDestinoId = aid;
        anotar(`Abrir a ${al.nombre}`);
        break;
      }

      case "crearAlumno": {
        const nombre = String(acc.nombreAlumno || acc.texto || "").trim();
        if (!nombre) return { ok: false, error: "Falta el nombre del alumno nuevo." };
        const dia = DIAS_VALIDOS.includes(acc.dia) ? acc.dia : "esporadico";
        const existentesDia = [...alumnosMap.values()].filter((a) => a.dia === dia && a.estado === "activo");
        const repPrevioIds = [];
        if (Array.isArray(acc.repertorioPrevio)) {
          for (const t of acc.repertorioPrevio) {
            if (!String(t || "").trim()) continue;
            const resSong = asegurarCancion(null, t, "");
            if (resSong.ok) repPrevioIds.push(resSong.cancion.id);
          }
        }
        const nuevo = {
          id: generarId(),
          nombre,
          dia,
          orden: existentesDia.length,
          estado: "activo",
          creadoEn: ahora,
          modificadoEn: ahora,
          ficha: {
            nacimiento: acc.nacimiento ? String(acc.nacimiento).trim() : "",
            cumpleanos: "",
            duracion: acc.duracion === 30 ? 30 : 60,
            bateriaEnCasa: typeof acc.bateriaEnCasa === "boolean" ? acc.bateriaEnCasa : null,
            nivelInicial: "",
            historia: "",
            repertorioPrevio: [...new Set(repPrevioIds)],
            datosCuriosos: []
          }
        };
        alumnosMap.set(nuevo.id, nuevo);
        tocados.alumnos.set(nuevo.id, { op: "put", value: nuevo });
        navegacion = { tipo: "abrirAlumno", alumnoId: nuevo.id };
        alumnoDestinoId = nuevo.id;
        for (const alias of [nombre, acc.alumnoId]) if (alias) creadosEnLote.set(normalizarTexto(String(alias)), nuevo.id);
        anotar(`Crear alumno: ${nombre} (${nombreDiaPorId(dia)})`, nuevo.id);
        break;
      }

      case "moverAlumno": {
        if (!al) return { ok: false, error: "Abrí un alumno para cambiarlo de día." };
        if (!DIAS_VALIDOS.includes(acc.dia)) return { ok: false, error: `Día inválido: "${acc.dia}"` };
        al.dia = acc.dia;
        al.modificadoEn = ahora;
        tocados.alumnos.set(al.id, { op: "put", value: al });
        anotar(`Pasar a ${al.nombre} a ${nombreDiaPorId(acc.dia)}`);
        break;
      }

      case "archivarAlumno":
      case "reactivarAlumno": {
        if (!al) return { ok: false, error: "Abrí un alumno para archivarlo o reactivarlo." };
        al.estado = acc.tipo === "archivarAlumno" ? "archivado" : "activo";
        al.modificadoEn = ahora;
        tocados.alumnos.set(al.id, { op: "put", value: al });
        anotar(acc.tipo === "archivarAlumno" ? `Archivar a ${al.nombre}` : `Reactivar a ${al.nombre}`);
        break;
      }

      case "agregarCancion": {
        const resSong = asegurarCancion(null, acc.tituloCancion || acc.texto, acc.artistaCancion || "");
        if (!resSong.ok) return resSong;
        anotar(
          resSong.nuevaEnCatalogo
            ? `Sumar canción al catálogo: ${resSong.cancion.titulo}${resSong.cancion.artista ? ` (${resSong.cancion.artista})` : ""}`
            : `La canción "${resSong.cancion.titulo}" ya estaba en el catálogo`,
          null
        );
        break;
      }

      case "agregarPedido": {
        const titulo = String(acc.tituloCancion || acc.texto || "").trim();
        if (!titulo) return { ok: false, error: "Falta el título del pedido de canción." };
        const pedido = {
          id: generarId(),
          cancion: titulo,
          cancionNorm: normalizarTexto(titulo),
          alumnoId: al ? al.id : null,
          alumnoNombre: al ? al.nombre : "General",
          fecha: fechaHoy,
          creadoEn: ahora
        };
        pedidosMap.set(pedido.id, pedido);
        tocados.pedidos.set(pedido.id, { op: "put", value: pedido });
        anotar(`Pedido a sacar: "${titulo}"${al ? ` (${al.nombre})` : ""}`);
        break;
      }

      case "quitarPedido": {
        let pid = resolverPedidoId(acc.pedidoId);
        if (!pid && (acc.tituloCancion || acc.texto)) {
          const norm = normalizarTexto(acc.tituloCancion || acc.texto);
          const match = [...pedidosMap.values()].find((p) => p.cancionNorm === norm && (!aid || p.alumnoId === aid));
          if (match) pid = match.id;
        }
        if (!pid) return { ok: false, error: "No encontré ese pedido para quitar." };
        const ped = pedidosMap.get(pid);
        pedidosMap.delete(pid);
        tocados.pedidos.set(pid, { op: "delete", key: pid });
        anotar(`Quitar pedido: "${ped.cancion}"`, ped.alumnoId);
        break;
      }

      case "agregarItem": {
        if (!al) {
          return { ok: false, error: "Primero abrí un alumno para anotar en su clase." };
        }
        if (!BLOQUES_CLASE_VALIDOS.includes(acc.bloque)) {
          return { ok: false, error: `Bloque de clase inválido: "${acc.bloque}"` };
        }
        const fCheck = validarFechaNoFutura(acc.fecha);
        if (!fCheck.ok) return fCheck;
        const fecha = fCheck.fecha;
        const clase = obtenerOCrearClase(al.id, fecha);
        const clasesDelAlumno = [...clasesMap.values()].filter((c) => c.alumnoId === al.id);

        if (acc.bloque === "repertorio") {
          const resSong = asegurarCancion(acc.cancionId, acc.tituloCancion || acc.texto, acc.artistaCancion || "");
          if (!resSong.ok) return resSong;
          const song = resSong.cancion;
          const esNueva = typeof acc.nueva === "boolean"
            ? acc.nueva
            : esCancionNuevaParaAlumno(song.id, song.tituloNorm, al, clasesDelAlumno, fecha);

          const item = {
            id: generarId(),
            bloque: "repertorio",
            texto: song.titulo,
            artista: song.artista || "",
            cancionId: song.id,
            nueva: esNueva,
            nota: typeof acc.nota === "string" ? acc.nota.trim() : ""
          };
          clase.items.push(item);
          clase.modificadoEn = ahora;
          tocados.clases.set(clase.id, { op: "put", value: clase });

          // Baja automática de pedidos si el alumno había pedido esta canción
          let bajoPedido = false;
          for (const p of [...pedidosMap.values()]) {
            if (p.alumnoId === al.id && p.cancionNorm === song.tituloNorm) {
              pedidosMap.delete(p.id);
              tocados.pedidos.set(p.id, { op: "delete", key: p.id });
              bajoPedido = true;
            }
          }

          anotar(
            `${esNueva ? "Canción NUEVA" : "Repertorio"}: ${song.titulo}${song.artista ? ` (${song.artista})` : ""}${resSong.nuevaEnCatalogo ? " · sumada al catálogo" : ""}${bajoPedido ? " · pedido cumplido" : ""}`
          );
        } else {
          const texto = String(acc.texto || "").trim();
          if (!texto) return { ok: false, error: `Falta el texto del ítem para ${acc.bloque}.` };
          const item = {
            id: generarId(),
            bloque: acc.bloque,
            texto,
            nuevo: Boolean(acc.nuevo),
            nota: typeof acc.nota === "string" ? acc.nota.trim() : ""
          };
          clase.items.push(item);
          clase.modificadoEn = ahora;
          tocados.clases.set(clase.id, { op: "put", value: clase });
          const etiquetasBloque = { actividades: "Actividad", ritmos: "Ritmos", breaks: "Breaks", tecnica: "Técnica" };
          anotar(`${etiquetasBloque[acc.bloque]}: ${texto}${item.nuevo ? " [NUEVO]" : ""}`);
        }
        if (fecha === fechaHoy) volverAHoy = true;
        break;
      }

      case "editarItem": {
        if (!al) return { ok: false, error: "No hay un alumno abierto." };
        const found = resolverItem(acc.itemId, aid);
        if (!found) return { ok: false, error: `No encontré el ítem "${acc.itemId}" para editar.` };
        const { clase, item } = found;
        if (acc.texto && String(acc.texto).trim()) item.texto = String(acc.texto).trim();
        if (typeof acc.nueva === "boolean" && item.bloque === "repertorio") item.nueva = acc.nueva;
        if (typeof acc.nuevo === "boolean") item.nuevo = acc.nuevo;
        if (typeof acc.nota === "string") item.nota = acc.nota.trim();
        if (acc.bloque === "repertorio" || item.bloque === "repertorio") {
          if (acc.cancionId || acc.tituloCancion) {
            const resSong = asegurarCancion(acc.cancionId, acc.tituloCancion, acc.artistaCancion || "");
            if (resSong.ok) {
              item.cancionId = resSong.cancion.id;
              item.texto = resSong.cancion.titulo;
              item.artista = resSong.cancion.artista || "";
            }
          }
        }
        clase.modificadoEn = ahora;
        tocados.clases.set(clase.id, { op: "put", value: clase });
        anotar(`Corregir ítem → "${item.texto}"`);
        break;
      }

      case "borrarItem": {
        if (!al) return { ok: false, error: "No hay un alumno abierto." };
        const found = resolverItem(acc.itemId, aid);
        if (!found) return { ok: false, error: `No encontré el ítem "${acc.itemId}" para borrar.` };
        const { clase, idx, item } = found;
        clase.items.splice(idx, 1);
        clase.modificadoEn = ahora;
        tocados.clases.set(clase.id, { op: "put", value: clase });
        anotar(`Borrar ítem: "${item.texto}"`);
        break;
      }

      case "fijarProximaClase": {
        if (!al) return { ok: false, error: "Abrí un alumno antes de fijar próxima clase." };
        const fCheck = validarFechaNoFutura(acc.fecha);
        if (!fCheck.ok) return fCheck;
        const texto = String(acc.texto || "").trim();
        const clase = obtenerOCrearClase(aid, fCheck.fecha);
        clase.proximaClase = texto;
        clase.modificadoEn = ahora;
        tocados.clases.set(clase.id, { op: "put", value: clase });
        anotar(`Próxima clase: "${texto}"`);
        if (fCheck.fecha === fechaHoy) volverAHoy = true;
        break;
      }

      case "marcarMetodo": {
        if (!al) {
          return { ok: false, error: "Abrí un alumno antes de marcar el Método." };
        }
        const fCheck = validarFechaNoFutura(acc.fecha);
        if (!fCheck.ok) return fCheck;
        const fecha = fCheck.fecha;

        const res = resolverAccionMetodo(acc);
        if (!res.ok) return res;

        const marcasAlumnoPrev = marcasDeAlumnoMap(aid);

        // Regla 1 de Claude §5.2: al marcar un módulo o grupo entero, limpiar primero marcas sueltas internas
        for (const refLimpiar of res.limpiarRefs) {
          const key = `${aid}::${refLimpiar}`;
          if (marcasMapGlobal.has(key)) {
            marcasMapGlobal.delete(key);
            tocados.marcas.set(key, { op: "delete", key });
          }
        }

        const registrarEnClase = acc.registrarEnClase !== false;
        const bloqueClase = bloqueClaseParaModulo(res.modulo);
        let clase = null;

        for (const m of res.marcas) {
          const key = `${aid}::${m.ref}`;
          const estadoPrevio = m.ref.startsWith("modulo-")
            ? (marcasAlumnoPrev.get(m.ref)?.estado || "nada")
            : obtenerEstadoEfectivo(m.ref, marcasAlumnoPrev).estado;

          // "Sin ver" se guarda SOLO si hay algo que tapar: una frase o un módulo entero ya marcado.
          // Si no hay nada que heredar, alcanza con borrar la marca.
          const heredado = obtenerEstadoHeredado(m.ref, marcasDeAlumnoMap(aid)).estado;
          if (m.estado === "nada" && heredado === "nada") {
            if (marcasMapGlobal.has(key)) {
              marcasMapGlobal.delete(key);
              tocados.marcas.set(key, { op: "delete", key });
            }
          } else {
            const rec = {
              key,
              alumnoId: aid,
              ref: m.ref,
              estado: m.estado,
              nota: m.nota || "",
              fecha,
              modificadoEn: ahora
            };
            marcasMapGlobal.set(key, rec);
            tocados.marcas.set(key, { op: "put", value: rec });
          }

          const etiqueta = etiquetaLegibleRef(m.ref);
          const estadoTxt = m.estado === "bien" ? "Sale bien" : m.estado === "proceso" ? "En proceso" : "Sin ver";
          const notaTxt = m.nota ? ` (${m.nota})` : "";
          anotar(`${etiqueta} → ${estadoTxt}${notaTxt}`);

          if (registrarEnClase && m.estado !== "nada") {
            if (!clase) clase = obtenerOCrearClase(aid, fecha);
            // Evitar duplicar si ya está el mismo ref en esta clase hoy
            const existente = (clase.items || []).find((i) => i.ref === m.ref);
            if (existente) {
              existente.estadoMetodo = m.estado;
              existente.nota = m.nota || existente.nota || "";
            } else {
              clase.items.push({
                id: generarId(),
                bloque: bloqueClase,
                texto: etiqueta,
                ref: m.ref,
                moduloId: res.modulo.id,
                estadoMetodo: m.estado,
                nota: m.nota || "",
                nuevo: estadoPrevio === "nada"
              });
            }
            clase.modificadoEn = ahora;
            tocados.clases.set(clase.id, { op: "put", value: clase });
          }
        }
        if (registrarEnClase && fecha === fechaHoy) volverAHoy = true;
        break;
      }

      case "marcarExtra": {
        if (!al) {
          return { ok: false, error: "Abrí un alumno antes de agregar un extra." };
        }
        const fCheck = validarFechaNoFutura(acc.fecha);
        if (!fCheck.ok) return fCheck;
        const fecha = fCheck.fecha;
        const titulo = String(acc.tituloExtra || acc.texto || "").trim();
        if (!titulo) return { ok: false, error: "Falta describir el ejercicio extra." };
        const estadoMarca = ["bien", "proceso", "nada"].includes(acc.estado) ? acc.estado : "proceso";
        const nota = typeof acc.nota === "string" ? acc.nota.trim() : "";

        // Buscar si ya existe un extra con ese título para este alumno
        const norm = normalizarTexto(titulo);
        let existente = null;
        for (const m of marcasMapGlobal.values()) {
          if (m.alumnoId === aid && m.ref.startsWith("extra-") && normalizarTexto(m.titulo || "") === norm) {
            existente = m;
            break;
          }
        }

        const ref = existente ? existente.ref : `extra-${generarId().slice(0, 8)}`;
        const key = `${aid}::${ref}`;
        if (estadoMarca === "nada") {
          marcasMapGlobal.delete(key);
          tocados.marcas.set(key, { op: "delete", key });
        } else {
          const rec = {
            key,
            alumnoId: aid,
            ref,
            titulo: existente ? existente.titulo : titulo,
            estado: estadoMarca,
            nota,
            fecha,
            modificadoEn: ahora
          };
          marcasMapGlobal.set(key, rec);
          tocados.marcas.set(key, { op: "put", value: rec });
        }

        const estadoTxt = estadoMarca === "bien" ? "Sale bien" : estadoMarca === "proceso" ? "En proceso" : "Eliminado";
        anotar(`Extra · ${titulo} → ${estadoTxt}${nota ? ` (${nota})` : ""}`);

        if (acc.registrarEnClase !== false && estadoMarca !== "nada") {
          const clase = obtenerOCrearClase(aid, fecha);
          clase.items.push({
            id: generarId(),
            bloque: BLOQUES_CLASE_VALIDOS.includes(acc.bloque) ? acc.bloque : "ritmos",
            texto: `Extra · ${titulo}`,
            ref,
            estadoMetodo: estadoMarca,
            nota,
            nuevo: !existente
          });
          clase.modificadoEn = ahora;
          tocados.clases.set(clase.id, { op: "put", value: clase });
          if (fecha === fechaHoy) volverAHoy = true;
        }
        break;
      }

      case "actualizarFicha": {
        if (!al) {
          return { ok: false, error: "Abrí un alumno antes de actualizar su ficha." };
        }
        if (!al.ficha) al.ficha = {};
        const campo = acc.campo;
        const val = acc.valor;
        if (campo === "duracion") {
          al.ficha.duracion = Number(val) === 30 ? 30 : 60;
          anotar(`Ficha: duración ${al.ficha.duracion} min`);
        } else if (campo === "bateriaEnCasa") {
          const norm = normalizarTexto(String(val));
          al.ficha.bateriaEnCasa = ["si", "true", "tiene", "1"].includes(norm);
          anotar(`Ficha: ${al.ficha.bateriaEnCasa ? "tiene batería en casa" : "sin batería en casa"}`);
        } else if (campo === "repertorioPrevio") {
          if (!Array.isArray(al.ficha.repertorioPrevio)) al.ficha.repertorioPrevio = [];
          const resSong = asegurarCancion(null, String(val || ""), "");
          if (!resSong.ok) return resSong;
          if (!al.ficha.repertorioPrevio.includes(resSong.cancion.id)) {
            al.ficha.repertorioPrevio.push(resSong.cancion.id);
          }
          anotar(`Repertorio previo: ${resSong.cancion.titulo}`);
        } else if (campo === "datoCurioso") {
          if (!Array.isArray(al.ficha.datosCuriosos)) al.ficha.datosCuriosos = [];
          const txt = String(val || "").trim();
          if (!txt) return { ok: false, error: "Falta el texto del dato curioso." };
          al.ficha.datosCuriosos.push({ id: generarId(), fecha: fechaHoy, texto: txt });
          anotar(`Dato curioso: "${txt}"`);
        } else if (["nacimiento", "cumpleanos", "nivelInicial", "historia"].includes(campo)) {
          al.ficha[campo] = String(val || "").trim();
          anotar(`Ficha (${campo}): ${al.ficha[campo]}`);
        } else {
          return { ok: false, error: `Campo de ficha desconocido: "${campo}"` };
        }
        al.modificadoEn = ahora;
        tocados.alumnos.set(al.id, { op: "put", value: al });
        break;
      }

      case "cambiarFecha": {
        if (!al) return { ok: false, error: "Abrí un alumno primero." };
        const fCheck = validarFechaNoFutura(acc.fecha);
        if (!fCheck.ok) return fCheck;
        const claseHoy = [...clasesMap.values()].find((c) => c.alumnoId === aid && c.fecha === fechaHoy);
        if (!claseHoy) return { ok: false, error: "No hay una clase cargada hoy para mover de fecha." };
        if (fCheck.fecha === fechaHoy) break;
        const destino = [...clasesMap.values()].find((c) => c.alumnoId === aid && c.fecha === fCheck.fecha);
        if (destino) {
          destino.items.push(...(claseHoy.items || []));
          if (claseHoy.proximaClase) destino.proximaClase = claseHoy.proximaClase;
          destino.modificadoEn = ahora;
          tocados.clases.set(destino.id, { op: "put", value: destino });
          clasesMap.delete(claseHoy.id);
          tocados.clases.set(claseHoy.id, { op: "delete", key: claseHoy.id });
        } else {
          claseHoy.fecha = fCheck.fecha;
          claseHoy.modificadoEn = ahora;
          tocados.clases.set(claseHoy.id, { op: "put", value: claseHoy });
        }
        anotar(`Mover clase de hoy al ${formatearFechaCorta(fCheck.fecha)}`);
        break;
      }

      case "borrarClase": {
        if (!al) return { ok: false, error: "Abrí un alumno primero." };
        borradosDeClase++;
        if (borradosDeClase > 1) {
          return { ok: false, error: "Por seguridad solo se puede borrar una clase por lote." };
        }
        const fCheck = validarFechaNoFutura(acc.fecha);
        if (!fCheck.ok) return fCheck;
        const objetivo = [...clasesMap.values()].find((c) => c.alumnoId === aid && c.fecha === fCheck.fecha);
        if (!objetivo) return { ok: false, error: `No hay clase registrada el ${formatearFechaCorta(fCheck.fecha)}.` };
        clasesMap.delete(objetivo.id);
        tocados.clases.set(objetivo.id, { op: "delete", key: objetivo.id });
        anotar(`Borrar clase del ${formatearFechaCorta(fCheck.fecha)}`);
        break;
      }
    }
  }

  // La nota pendiente que se está procesando se va junto con lo que se guarda, nunca antes
  if (notaPendienteId) {
    for (const cl of clasesMap.values()) {
      if (!(cl.notasPendientes || []).some((n) => n.id === notaPendienteId)) continue;
      cl.notasPendientes = cl.notasPendientes.filter((n) => n.id !== notaPendienteId);
      cl.modificadoEn = ahora;
      tocados.clases.set(cl.id, { op: "put", value: cl });
    }
  }

  // Armar lista plana de operaciones y snapshot de Deshacer a partir del estado ORIGINAL
  const ops = [];
  const undoOps = [];

  const originales = {
    alumnos: new Map(estado.alumnos.map((a) => [a.id, a])),
    clases: new Map(estado.clases.map((c) => [c.id, c])),
    marcas: new Map(estado.marcas.map((m) => [m.key, m])),
    canciones: new Map(estado.canciones.map((s) => [s.id, s])),
    pedidos: new Map(estado.pedidos.map((p) => [p.id, p]))
  };

  for (const [storeName, mapCambios] of Object.entries(tocados)) {
    const origMap = originales[storeName];
    for (const [key, cambio] of mapCambios.entries()) {
      const previo = origMap.get(key);
      // Lo que queda igual que antes no se escribe ni cuenta para Deshacer
      if (cambio.op === "put" ? previo && mismoContenido(previo, cambio.value) : !previo) continue;
      ops.push({ store: storeName, ...cambio });
      if (previo) {
        undoOps.push({ store: storeName, op: "put", value: clonar(previo) });
      } else {
        undoOps.push({ store: storeName, op: "delete", key });
      }
    }
  }

  // Con un solo alumno, su nombre va en el título. Con varios, cada renglón dice de quién es
  const nombreDe = (id) => alumnosMap.get(id)?.nombre || "";
  const alumnosDelLote = [...new Set(renglones.map((r) => r.alumnoId).filter(nombreDe))];
  const variosAlumnos = alumnosDelLote.length > 1;
  const resumenHumano = renglones.map((r) =>
    variosAlumnos && nombreDe(r.alumnoId) ? `${nombreDe(r.alumnoId)} · ${r.texto}` : r.texto
  );

  return {
    ok: true,
    plan: {
      ops,
      undoOps,
      resumenHumano,
      alumnoNombre: alumnosDelLote.length === 1 ? nombreDe(alumnosDelLote[0]) : "",
      navegacion,
      volverAHoy
    }
  };
}

/**
 * Aplica un plan previamente validado en una sola transacción atómica y guarda el snapshot para Deshacer.
 */
export async function aplicarPlan(plan, storageAdapter) {
  if (!plan) return null;
  const huboCambios = plan.ops.length > 0;
  const base = { navegacion: plan.navegacion, volverAHoy: plan.volverAHoy, huboCambios };
  if (!huboCambios) {
    const texto = plan.resumenHumano.join(" · ");
    return { ...base, resumenTira: plan.navegacion ? texto : `Sin cambios · ${texto}` };
  }

  await storageAdapter.aplicarCambiosAtomicos(plan.ops);
  const resto = plan.resumenHumano.length - 3;
  const resumen = `${plan.alumnoNombre ? `Guardado en ${plan.alumnoNombre}` : "Guardado"} · ${plan.resumenHumano.slice(0, 3).join(" · ")}${resto > 0 ? ` (+${resto})` : ""}`;
  ultimoUndo = { undoOps: plan.undoOps, resumen };
  return { ...base, resumenTira: resumen };
}

/**
 * Deshace el último lote aplicado (funciona incluso después de cambiar de alumno).
 */
export async function deshacerUltimo(storageAdapter) {
  if (!ultimoUndo) return { ok: false, mensaje: "No hay nada para deshacer." };
  const copia = ultimoUndo;
  await storageAdapter.aplicarCambiosAtomicos(copia.undoOps);
  ultimoUndo = null;
  return { ok: true, mensaje: `Se deshizo: ${copia.resumen}` };
}

/**
 * Guarda texto dictado como nota pendiente en la hoja de hoy cuando falla la IA o internet.
 */
export async function guardarNotaPendiente(alumnoId, textoLiteral, motivo, estado, storageAdapter, fechaHoy = hoyLocal()) {
  const ahora = ahoraLocalISO();
  let clase = estado.clases.find((c) => c.alumnoId === alumnoId && c.fecha === fechaHoy);
  clase = clase ? clonar(clase) : crearClaseVacia(alumnoId, fechaHoy, ahora);
  if (!Array.isArray(clase.notasPendientes)) clase.notasPendientes = [];
  clase.notasPendientes.push({
    id: generarId(),
    texto: String(textoLiteral || "").trim(),
    motivo: motivo || "",
    creadoEn: ahora
  });
  clase.modificadoEn = ahora;
  await storageAdapter.aplicarCambiosAtomicos([{ store: "clases", op: "put", value: clase }]);
  limpiarUndo();
  return clase;
}

export async function eliminarNotaPendiente(clase, notaId, storageAdapter) {
  const copia = clonar(clase);
  copia.notasPendientes = (copia.notasPendientes || []).filter((n) => n.id !== notaId);
  copia.modificadoEn = ahoraLocalISO();
  await storageAdapter.aplicarCambiosAtomicos([{ store: "clases", op: "put", value: copia }]);
  limpiarUndo();
  return copia;
}

/**
 * Helpers directos para acciones manuales (tocar casilleros del Mapa, editar Ficha, reordenar, fotos).
 * Todos pasan por la misma persistencia atómica. Los que no se pueden deshacer descartan el Deshacer
 * anterior: devolver un registro a como estaba antes pisaría también este cambio.
 */
export async function guardarMarcaDirecta(alumnoId, ref, estadoMarca, nota, extraTitulo, estado, storageAdapter, fechaHoy = hoyLocal()) {
  const key = `${alumnoId}::${ref}`;
  const ahora = ahoraLocalISO();
  const prev = estado.marcas.find((m) => m.key === key) || null;
  const ops = [];
  const undoOps = [];

  if (estadoMarca === "nada" && !ref.startsWith("modulo-")) {
    // Si está dentro de un módulo/grupo marcado entero, guardamos excepción `nada`
    const marcasAlumno = new Map(estado.marcas.filter((m) => m.alumnoId === alumnoId).map((m) => [m.ref, m]));
    const heredado = obtenerEstadoHeredado(ref, marcasAlumno).estado !== "nada";
    if (heredado) {
      ops.push({
        store: "marcas",
        op: "put",
        value: { key, alumnoId, ref, estado: "nada", nota: "", fecha: fechaHoy, modificadoEn: ahora }
      });
    } else {
      ops.push({ store: "marcas", op: "delete", key });
    }
  } else if (estadoMarca === "nada" && ref.startsWith("modulo-")) {
    ops.push({ store: "marcas", op: "delete", key });
  } else {
    const rec = { key, alumnoId, ref, estado: estadoMarca, nota: String(nota || "").trim(), fecha: fechaHoy, modificadoEn: ahora };
    if (ref.startsWith("extra-")) rec.titulo = String(extraTitulo || prev?.titulo || "Extra").trim();
    ops.push({ store: "marcas", op: "put", value: rec });
  }

  if (prev) undoOps.push({ store: "marcas", op: "put", value: clonar(prev) });
  else undoOps.push({ store: "marcas", op: "delete", key });

  const [cambio] = ops;
  const quedaIgual = cambio.op === "put" ? prev && mismoContenido(prev, cambio.value) : !prev;
  if (quedaIgual) return false;

  await storageAdapter.aplicarCambiosAtomicos(ops);
  const label = ref.startsWith("extra-") ? (extraTitulo || prev?.titulo || "Extra") : etiquetaLegibleRef(ref);
  ultimoUndo = { undoOps, resumen: `Marca actualizada: ${label}` };
  return true;
}

export async function reordenarAlumnosEnDia(idsOrdenados, estado, storageAdapter) {
  const ahora = ahoraLocalISO();
  const ops = [];
  idsOrdenados.forEach((id, idx) => {
    const al = estado.alumnos.find((a) => a.id === id);
    if (al && al.orden !== idx) {
      ops.push({ store: "alumnos", op: "put", value: { ...clonar(al), orden: idx, modificadoEn: ahora } });
    }
  });
  if (ops.length === 0) return;
  await storageAdapter.aplicarCambiosAtomicos(ops);
  limpiarUndo();
}

export async function agregarFotoAClase(alumnoId, fecha, blob, tipo, estado, storageAdapter) {
  const ahora = ahoraLocalISO();
  let clase = estado.clases.find((c) => c.alumnoId === alumnoId && c.fecha === fecha);
  clase = clase ? clonar(clase) : crearClaseVacia(alumnoId, fecha, ahora);
  const fotoId = generarId();
  if (!Array.isArray(clase.fotoIds)) clase.fotoIds = [];
  clase.fotoIds.push(fotoId);
  clase.modificadoEn = ahora;

  await storageAdapter.aplicarCambiosAtomicos([
    { store: "fotos", op: "put", value: { id: fotoId, claseId: clase.id, blob, tipo, creadoEn: ahora } },
    { store: "clases", op: "put", value: clase }
  ]);
  limpiarUndo();
  return { clase, fotoId };
}

export async function borrarFotoDeClase(clase, fotoId, storageAdapter) {
  const copia = clonar(clase);
  copia.fotoIds = (copia.fotoIds || []).filter((id) => id !== fotoId);
  copia.modificadoEn = ahoraLocalISO();
  await storageAdapter.aplicarCambiosAtomicos([
    { store: "fotos", op: "delete", key: fotoId },
    { store: "clases", op: "put", value: copia }
  ]);
  limpiarUndo();
  return copia;
}

export function etiquetaModuloCorta(mod) {
  return nombreModuloConNumero(mod);
}
