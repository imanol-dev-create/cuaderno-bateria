// Controlador principal del Cuaderno Digital de Clases de Batería (Versión 1).

import { GEMINI_MODEL } from "../data/reglas-ia.js";
import {
  agregarFotoAClase,
  aplicarPlan,
  borrarFotoDeClase,
  calcularRepertorioAlumno,
  deshacerUltimo,
  eliminarNotaPendiente,
  guardarMarcaDirecta,
  guardarNotaPendiente,
  hayUndoDisponible,
  limpiarUndo,
  previsualizarLote,
  reordenarAlumnosEnDia
} from "./acciones.js";
import { ControladorDictado } from "./dictado.js";
import { consultarGemini, probarConexionGemini } from "./ia.js";
import { listarEnProceso } from "./metodo-helper.js";
import * as storage from "./storage.js";
import { renderHojaClase, renderPanelFicha, renderPanelRepertorio } from "./ui-alumno.js";
import { renderMapaMateriaPrima } from "./ui-mapa.js";
import {
  DIAS_SEMANA,
  comprimirImagenWebP,
  diaSemanaActual,
  diasDesde,
  el,
  formatearFechaCorta,
  generarId,
  hoyLocal,
  limpiarNodo,
  nombreDiaPorId,
  normalizarTexto
} from "./utils.js";

const DIAS_AVISO_BACKUP = 14;

const appState = {
  estado: { alumnos: [], clases: [], marcas: [], canciones: [], pedidos: [], config: {} },
  diaSeleccionado: diaSemanaActual(),
  alumnoActivoId: null,
  fechaVista: hoyLocal(),
  fechaHoyActual: hoyLocal(),
  panelAbierto: null, // "repertorio" | "mapa" | "ficha" | null
  mapaUI: { moduloAbiertoId: null, grupoAbiertoRef: null, refEditando: null },
  ocultarNotas: storage.leerLS(storage.LS_KEYS.OCULTAR_NOTAS, "0") === "1",
  chatAbierto: false,
  historialChat: [],
  // Vista previa "Entendí esto → Confirmar": { plan, acciones, tablasCortas, origenId, texto, fechaHoy, notaId }.
  // `origenId` es el alumno que estaba abierto al tocar Enviar, y no cambia aunque se abra a otro.
  planPendiente: null,
  borradores: storage.leerBorradores(), // Texto de la barra, uno por alumno
  dictadoPara: "", // De quién es lo que se está grabando
  esperandoDictado: false,
  procesandoIA: false,
  guardando: false,
  fotosCacheUrls: [], // ObjectURLs activos para liberar memoria al re-renderizar
  persistenciaConcedida: false,
  streamCamara: null
};

// Referencias DOM
const dom = {
  bannerPestana: document.getElementById("banner-pestana"),
  btnHome: document.getElementById("btn-home"),
  btnPedidosGlobal: document.getElementById("btn-pedidos-global"),
  badgePedidos: document.getElementById("badge-pedidos"),
  btnChatToggle: document.getElementById("btn-chat-toggle"),
  btnAjustes: document.getElementById("btn-ajustes"),
  dotBackup: document.getElementById("dot-backup"),

  diasNav: document.getElementById("dias-nav"),
  btnEsporadicos: document.getElementById("btn-esporadicos"),
  countEsporadicos: document.getElementById("count-esporadicos"),
  sidebarTituloDia: document.getElementById("sidebar-titulo-dia"),
  sidebarCountDia: document.getElementById("sidebar-count-dia"),
  listaAlumnos: document.getElementById("lista-alumnos"),
  btnNuevoAlumno: document.getElementById("btn-nuevo-alumno"),
  countArchivados: document.getElementById("count-archivados"),
  listaArchivados: document.getElementById("lista-archivados"),

  vistaVacia: document.getElementById("vista-vacia"),
  vistaAlumno: document.getElementById("vista-alumno"),
  btnBienvenidaNuevo: document.getElementById("btn-bienvenida-nuevo"),
  btnBienvenidaAjustes: document.getElementById("btn-bienvenida-ajustes"),

  alumnoNombre: document.getElementById("alumno-nombre"),
  btnPanelRepertorio: document.getElementById("btn-panel-repertorio"),
  btnPanelMapa: document.getElementById("btn-panel-mapa"),
  btnPanelFicha: document.getElementById("btn-panel-ficha"),
  countRepertorio: document.getElementById("count-repertorio"),
  countMapa: document.getElementById("count-mapa"),
  panelDesplegable: document.getElementById("panel-desplegable"),
  hojaClase: document.getElementById("hoja-clase"),

  panelChat: document.getElementById("panel-chat"),
  btnChatLimpiar: document.getElementById("btn-chat-limpiar"),
  btnChatCerrar: document.getElementById("btn-chat-cerrar"),
  chatMensajes: document.getElementById("chat-mensajes"),

  previewCard: document.getElementById("preview-card"),
  previewTitulo: document.getElementById("preview-titulo"),
  previewLista: document.getElementById("preview-lista"),
  btnPreviewCancelar: document.getElementById("btn-preview-cancelar"),
  btnPreviewConfirmar: document.getElementById("btn-preview-confirmar"),

  toastTira: document.getElementById("toast-tira"),
  toastTexto: document.getElementById("toast-texto"),
  btnDeshacer: document.getElementById("btn-deshacer"),
  btnToastCerrar: document.getElementById("btn-toast-cerrar"),

  btnMic: document.getElementById("btn-mic"),
  micLabel: document.getElementById("mic-label"),
  inputDictado: document.getElementById("input-dictado"),
  btnEnviar: document.getElementById("btn-enviar"),
  enviarLabel: document.getElementById("enviar-label"),

  modalBackdrop: document.getElementById("modal-backdrop"),
  modalTitulo: document.getElementById("modal-titulo"),
  modalCuerpo: document.getElementById("modal-cuerpo"),
  btnModalCerrar: document.getElementById("btn-modal-cerrar")
};

// Controlador de dictado continuo
const dictado = new ControladorDictado({
  onTexto: (txt) => escribirBorrador(appState.dictadoPara, txt),
  onEstado: (st) => {
    dom.btnMic.classList.remove("grabando", "error");
    if (st === "grabando") {
      dom.btnMic.classList.add("grabando");
      dom.micLabel.textContent = "Frenar";
      dom.inputDictado.readOnly = true;
    } else if (st === "error") {
      dom.btnMic.classList.add("error");
      dom.micLabel.textContent = "Dictar";
      dom.inputDictado.readOnly = false;
    } else {
      dom.micLabel.textContent = "Dictar";
      dom.inputDictado.readOnly = false;
    }
  },
  onError: (msg) => mostrarToast(msg, "aviso", false)
});

// --- Inicialización ---
async function iniciar() {
  storage.iniciarDetectorPestanaDuplicada(() => {
    dom.bannerPestana.classList.remove("oculto");
  });

  appState.persistenciaConcedida = await storage.solicitarPersistencia();
  await storage.abrirDB();
  await storage.verificarYMigrarEsquema();
  await storage.sembrarCatalogoInicial();
  await recargarEstado();

  // Recuperar borrador si hubo cierre accidental (el de cada alumno vuelve al abrirlo)
  dom.inputDictado.value = leerBorrador(null);

  enlazarEventos();
  renderTodo();
}

async function recargarEstado() {
  appState.estado = await storage.cargarEstadoCompleto();
  actualizarAvisoBackup();
  if (!hayUndoDisponible()) dom.btnDeshacer.classList.add("oculto");
}

// --- Borradores: cada alumno tiene su propio texto en la barra, así nunca pasa de uno a otro ---
function leerBorrador(alumnoId) {
  return appState.borradores[alumnoId || ""] || "";
}

function escribirBorrador(alumnoId, texto) {
  const clave = alumnoId || "";
  if (texto) appState.borradores[clave] = texto;
  else delete appState.borradores[clave];
  storage.guardarBorradores(appState.borradores);
  if (clave === (appState.alumnoActivoId || "") && dom.inputDictado.value !== texto) dom.inputDictado.value = texto;
  pintarEstadoPreview();
}

/** Vacía la barra solo si sigue teniendo el texto que ya se usó: lo que se escribió después se conserva. */
function vaciarBorradorUsado(alumnoId, textoUsado) {
  if (leerBorrador(alumnoId).trim() === textoUsado) escribirBorrador(alumnoId, "");
}

function cambiarAlumnoActivo(alumnoId) {
  if (dictado.grabando) dictado.detener();
  // Un texto escrito sin alumno abierto pasa al que se abre, si no se envió todavía
  const suelto = leerBorrador(null);
  const sueltoEnUso = appState.procesandoIA || (appState.planPendiente && !appState.planPendiente.origenId);
  if (!appState.alumnoActivoId && alumnoId && suelto && !sueltoEnUso && !leerBorrador(alumnoId)) {
    escribirBorrador(null, "");
    escribirBorrador(alumnoId, suelto);
    if (!appState.dictadoPara) appState.dictadoPara = alumnoId;
  }
  appState.alumnoActivoId = alumnoId;
  dom.inputDictado.value = leerBorrador(alumnoId);
  pintarEstadoPreview();
}

function nombreAlumno(alumnoId) {
  return appState.estado.alumnos.find((a) => a.id === alumnoId)?.nombre || "";
}

function actualizarFechaSiCambioMedianoche() {
  const nuevoHoy = hoyLocal();
  if (nuevoHoy !== appState.fechaHoyActual) {
    const estabaEnHoy = appState.fechaVista === appState.fechaHoyActual;
    appState.fechaHoyActual = nuevoHoy;
    if (estabaEnHoy) appState.fechaVista = nuevoHoy;
    renderAlumno();
  }
}

function actualizarAvisoBackup() {
  const tieneDatos = appState.estado.alumnos.length > 0 || appState.estado.clases.length > 0;
  const ultimo = appState.estado.config.ultimoBackup || storage.leerLS(storage.LS_KEYS.ULTIMO_BACKUP, "");
  const dias = diasDesde(ultimo);
  const avisar = tieneDatos && (dias === null || dias >= DIAS_AVISO_BACKUP);
  dom.dotBackup.classList.toggle("oculto", !avisar);
}

// --- Enlace de eventos ---
function enlazarEventos() {
  window.addEventListener("focus", actualizarFechaSiCambioMedianoche);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) actualizarFechaSiCambioMedianoche();
  });

  dom.btnHome.addEventListener("click", () => {
    cambiarAlumnoActivo(null);
    appState.panelAbierto = null;
    renderTodo();
  });

  dom.btnEsporadicos.addEventListener("click", () => {
    appState.diaSeleccionado = "esporadico";
    renderSidebar();
  });

  dom.btnNuevoAlumno.addEventListener("click", abrirModalNuevoAlumno);
  dom.btnBienvenidaNuevo.addEventListener("click", abrirModalNuevoAlumno);
  dom.btnBienvenidaAjustes.addEventListener("click", abrirModalAjustes);
  dom.btnAjustes.addEventListener("click", abrirModalAjustes);
  dom.btnPedidosGlobal.addEventListener("click", abrirModalPedidosGlobal);

  // Botones desplegables del alumno (1 clic abre, 1 clic cierra)
  for (const btn of [dom.btnPanelRepertorio, dom.btnPanelMapa, dom.btnPanelFicha]) {
    btn.addEventListener("click", () => {
      const target = btn.dataset.panel;
      appState.panelAbierto = appState.panelAbierto === target ? null : target;
      renderAlumno();
    });
  }

  // Panel Chat IA
  dom.btnChatToggle.addEventListener("click", () => {
    appState.chatAbierto = !appState.chatAbierto;
    renderChat();
  });
  dom.btnChatCerrar.addEventListener("click", () => {
    appState.chatAbierto = false;
    appState.historialChat = [];
    renderChat();
  });
  dom.btnChatLimpiar.addEventListener("click", () => {
    appState.historialChat = [];
    renderChat();
  });

  // Micrófono y barra de dictado
  dom.btnMic.addEventListener("click", () => {
    if (dictado.grabando) {
      dictado.detener();
    } else {
      appState.dictadoPara = appState.alumnoActivoId || "";
      dictado.iniciar(dom.inputDictado.value);
    }
  });

  dom.inputDictado.addEventListener("input", () => {
    escribirBorrador(appState.alumnoActivoId, dom.inputDictado.value);
  });

  dom.inputDictado.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && !ev.shiftKey) {
      ev.preventDefault();
      // Si el texto cambió desde la vista previa, Enter vuelve a consultar en vez de guardar lo viejo
      const esLaDeEsteAlumno = appState.planPendiente?.origenId === appState.alumnoActivoId;
      if (esLaDeEsteAlumno && previewVigente() && !dictado.grabando) confirmarPlanPendiente();
      else enviarDesdeBarra();
    }
  });

  dom.btnEnviar.addEventListener("click", enviarDesdeBarra);

  // Preview "Entendí esto → Confirmar"
  dom.btnPreviewConfirmar.addEventListener("click", confirmarPlanPendiente);
  dom.btnPreviewCancelar.addEventListener("click", () => {
    const pend = appState.planPendiente;
    cerrarPreview();
    // La nota pendiente sigue en su hoja: no hace falta dejarla también en la barra
    if (pend?.notaId) vaciarBorradorUsado(pend.origenId, pend.texto);
    dom.inputDictado.focus();
  });

  // Toast y Deshacer
  dom.btnDeshacer.addEventListener("click", async () => {
    try {
      const res = await deshacerUltimo(storage);
      await recargarEstado();
      if (appState.alumnoActivoId && !nombreAlumno(appState.alumnoActivoId)) cambiarAlumnoActivo(null);
      renderTodo();
      mostrarToast(res.mensaje, res.ok ? "ok" : "aviso", false);
    } catch (err) {
      mostrarToast(`No se pudo deshacer (tus datos quedaron como estaban): ${err.message}`, "aviso", true);
    }
  });
  dom.btnToastCerrar.addEventListener("click", () => dom.toastTira.classList.add("oculto"));

  // Modal
  dom.btnModalCerrar.addEventListener("click", cerrarModal);
  dom.modalBackdrop.addEventListener("click", (ev) => {
    if (ev.target === dom.modalBackdrop) cerrarModal();
  });
}

// --- Render global ---
function renderTodo() {
  renderTopbar();
  renderSidebar();
  renderAlumno();
  renderChat();
}

function renderTopbar() {
  const nPed = appState.estado.pedidos.length;
  dom.badgePedidos.textContent = String(nPed);
  dom.badgePedidos.classList.toggle("oculto", nPed === 0);
  dom.btnChatToggle.classList.toggle("activo", appState.chatAbierto);
}

function renderSidebar() {
  limpiarNodo(dom.diasNav);
  for (const d of DIAS_SEMANA) {
    dom.diasNav.appendChild(
      el("button", {
        type: "button",
        className: `dia-tab${appState.diaSeleccionado === d.id ? " activo" : ""}`,
        onClick: () => {
          appState.diaSeleccionado = d.id;
          renderSidebar();
        }
      }, d.corto)
    );
  }

  const activos = appState.estado.alumnos.filter((a) => a.estado !== "archivado");
  const archivados = appState.estado.alumnos.filter((a) => a.estado === "archivado");
  const esporadicos = activos.filter((a) => a.dia === "esporadico");

  dom.countEsporadicos.textContent = String(esporadicos.length);
  dom.btnEsporadicos.classList.toggle("activo", appState.diaSeleccionado === "esporadico");

  const delDia = activos
    .filter((a) => a.dia === appState.diaSeleccionado)
    .sort((a, b) => (a.orden ?? 999) - (b.orden ?? 999) || a.nombre.localeCompare(b.nombre, "es"));

  dom.sidebarTituloDia.textContent = nombreDiaPorId(appState.diaSeleccionado);
  dom.sidebarCountDia.textContent = String(delDia.length);

  limpiarNodo(dom.listaAlumnos);
  if (delDia.length === 0) {
    dom.listaAlumnos.appendChild(el("li", { className: "lista-vacia-msg" }, "Sin alumnos este día."));
  } else {
    delDia.forEach((al, idx) => {
      const esActivo = al.id === appState.alumnoActivoId;
      const mover = async (delta) => {
        const nuevoIdx = idx + delta;
        if (nuevoIdx < 0 || nuevoIdx >= delDia.length) return;
        const ids = delDia.map((x) => x.id);
        const [item] = ids.splice(idx, 1);
        ids.splice(nuevoIdx, 0, item);
        await reordenarAlumnosEnDia(ids, appState.estado, storage);
        await recargarEstado();
        renderSidebar();
      };

      const row = el("li", { className: `alumno-row${esActivo ? " activo" : ""}` },
        el("button", {
          type: "button",
          className: "alumno-row-btn",
          onClick: () => seleccionarAlumno(al.id)
        }, al.nombre),
        delDia.length > 1
          ? el("div", { className: "alumno-orden-btns" },
              el("button", { type: "button", className: "btn-mini-orden", title: "Subir", onClick: () => mover(-1) }, "▲"),
              el("button", { type: "button", className: "btn-mini-orden", title: "Bajar", onClick: () => mover(1) }, "▼")
            )
          : null
      );
      dom.listaAlumnos.appendChild(row);
    });
  }

  dom.countArchivados.textContent = String(archivados.length);
  limpiarNodo(dom.listaArchivados);
  for (const ar of archivados) {
    dom.listaArchivados.appendChild(
      el("li", { className: "archivado-item" },
        el("span", null, ar.nombre),
        el("button", {
          type: "button",
          onClick: () => seleccionarAlumno(ar.id)
        }, "Ver")
      )
    );
  }
}

function seleccionarAlumno(alumnoId) {
  cambiarAlumnoActivo(alumnoId);
  appState.fechaHoyActual = hoyLocal();
  appState.fechaVista = appState.fechaHoyActual; // Abre siempre directo en la hoja de HOY
  appState.panelAbierto = null;
  appState.mapaUI = { moduloAbiertoId: null, grupoAbiertoRef: null, refEditando: null };
  appState.historialChat = []; // Limpia conversación al cambiar de alumno

  const al = appState.estado.alumnos.find((a) => a.id === alumnoId);
  if (al && al.estado !== "archivado") {
    appState.diaSeleccionado = al.dia;
  }
  renderTodo();
}

function liberarFotosCache() {
  for (const u of appState.fotosCacheUrls) URL.revokeObjectURL(u);
  appState.fotosCacheUrls = [];
}

async function renderAlumno() {
  liberarFotosCache();
  const alumno = appState.estado.alumnos.find((a) => a.id === appState.alumnoActivoId);
  if (!alumno) {
    dom.vistaVacia.classList.remove("oculto");
    dom.vistaAlumno.classList.add("oculto");
    return;
  }

  dom.vistaVacia.classList.add("oculto");
  dom.vistaAlumno.classList.remove("oculto");
  dom.alumnoNombre.textContent = alumno.nombre;

  const clasesAlumno = appState.estado.clases.filter((c) => c.alumnoId === alumno.id);
  const cancionesMap = new Map(appState.estado.canciones.map((c) => [c.id, c]));
  const repertorio = calcularRepertorioAlumno(alumno, clasesAlumno, cancionesMap);

  const marcasAlumno = appState.estado.marcas.filter((m) => m.alumnoId === alumno.id);
  const marcasAlumnoMap = new Map(marcasAlumno.map((m) => [m.ref, m]));
  const enProceso = listarEnProceso(marcasAlumnoMap);

  dom.countRepertorio.textContent = String(repertorio.length);
  dom.countMapa.textContent = enProceso.length > 0 ? `${enProceso.length} en proc.` : `${marcasAlumno.length}`;

  // Estado visual de los 3 botones desplegables
  for (const [key, btn] of [
    ["repertorio", dom.btnPanelRepertorio],
    ["mapa", dom.btnPanelMapa],
    ["ficha", dom.btnPanelFicha]
  ]) {
    const activo = appState.panelAbierto === key;
    btn.classList.toggle("activo", activo);
    btn.setAttribute("aria-expanded", activo ? "true" : "false");
  }

  // Render del desplegable activo (si hay uno abierto)
  if (!appState.panelAbierto) {
    dom.panelDesplegable.classList.add("oculto");
    limpiarNodo(dom.panelDesplegable);
  } else {
    dom.panelDesplegable.classList.remove("oculto");
    if (appState.panelAbierto === "repertorio") {
      const pedidosAl = appState.estado.pedidos.filter((p) => p.alumnoId === alumno.id);
      renderPanelRepertorio(dom.panelDesplegable, {
        alumno,
        clasesAlumno,
        canciones: appState.estado.canciones,
        pedidosAlumno: pedidosAl,
        onAgregarCancionHoy: (titulo) => ejecutarAccionDirecta([{ tipo: "agregarItem", bloque: "repertorio", tituloCancion: titulo }]),
        onAgregarPedido: (titulo) => ejecutarAccionDirecta([{ tipo: "agregarPedido", tituloCancion: titulo, alumnoId: alumno.id }]),
        onQuitarPedido: (pid) => ejecutarAccionDirecta([{ tipo: "quitarPedido", pedidoId: pid }]),
        onCerrar: () => { appState.panelAbierto = null; renderAlumno(); }
      });
    } else if (appState.panelAbierto === "mapa") {
      renderMapaMateriaPrima(dom.panelDesplegable, {
        alumno,
        marcasAlumnoMap,
        ocultarNotas: appState.ocultarNotas,
        estadoUI: appState.mapaUI,
        onToggleOcultarNotas: () => {
          appState.ocultarNotas = !appState.ocultarNotas;
          storage.escribirLS(storage.LS_KEYS.OCULTAR_NOTAS, appState.ocultarNotas ? "1" : "0");
          renderAlumno();
        },
        onGuardarMarca: async (ref, estadoMarca, nota, extraTitulo) => {
          const cambio = await guardarMarcaDirecta(alumno.id, ref, estadoMarca, nota, extraTitulo, appState.estado, storage, hoyLocal());
          await recargarEstado();
          renderAlumno();
          mostrarToast(cambio ? `Actualizado en ${alumno.nombre}` : "Sin cambios", "ok", cambio);
        },
        onMarcarModuloOGrupo: async (params) => {
          await ejecutarAccionDirecta([{
            tipo: "marcarMetodo",
            ...params,
            registrarEnClase: false
          }]);
        },
        onMarcarBloqueLista: async (moduloId, nombreBloque, estadoMarca) => {
          await ejecutarAccionDirecta([{
            tipo: "marcarMetodo",
            modulo: moduloId,
            alcance: "bloque",
            bloqueLista: nombreBloque,
            estado: estadoMarca,
            registrarEnClase: false
          }]);
        },
        onCerrar: () => { appState.panelAbierto = null; renderAlumno(); }
      });
    } else if (appState.panelAbierto === "ficha") {
      renderPanelFicha(dom.panelDesplegable, {
        alumno,
        canciones: appState.estado.canciones,
        onGuardarFicha: async (datos) => {
          const alCopia = JSON.parse(JSON.stringify(alumno));
          alCopia.ficha = { ...(alCopia.ficha || {}), ...datos };
          await guardarSinDeshacer([{ store: "alumnos", op: "put", value: alCopia }]);
          await recargarEstado();
          renderAlumno();
          mostrarToast(`Ficha de ${alumno.nombre} actualizada`, "ok", false);
        },
        onAgregarRepertorioPrevio: (titulo) => ejecutarAccionDirecta([{ tipo: "actualizarFicha", campo: "repertorioPrevio", valor: titulo }]),
        onQuitarRepertorioPrevio: async (cid) => {
          const alCopia = JSON.parse(JSON.stringify(alumno));
          alCopia.ficha.repertorioPrevio = (alCopia.ficha.repertorioPrevio || []).filter((id) => id !== cid);
          await guardarSinDeshacer([{ store: "alumnos", op: "put", value: alCopia }]);
          await recargarEstado();
          renderAlumno();
        },
        onAgregarDatoCurioso: (txt) => ejecutarAccionDirecta([{ tipo: "actualizarFicha", campo: "datoCurioso", valor: txt }]),
        onQuitarDatoCurioso: async (did) => {
          const alCopia = JSON.parse(JSON.stringify(alumno));
          alCopia.ficha.datosCuriosos = (alCopia.ficha.datosCuriosos || []).filter((d) => d.id !== did);
          await guardarSinDeshacer([{ store: "alumnos", op: "put", value: alCopia }]);
          await recargarEstado();
          renderAlumno();
        },
        onCambiarDia: (nuevoDia) => ejecutarAccionDirecta([{ tipo: "moverAlumno", alumnoId: alumno.id, dia: nuevoDia }]),
        onToggleArchivar: () => ejecutarAccionDirecta([{
          tipo: alumno.estado === "archivado" ? "reactivarAlumno" : "archivarAlumno",
          alumnoId: alumno.id
        }]),
        onCerrar: () => { appState.panelAbierto = null; renderAlumno(); }
      });
    }
  }

  // Render de la hoja de clase (HOY o fecha elegida)
  const claseVista = clasesAlumno.find((c) => c.fecha === appState.fechaVista) || null;
  const fechasConClase = clasesAlumno
    .filter((c) => (c.items?.length || 0) > 0 || c.proximaClase || (c.notasPendientes?.length || 0) > 0 || (c.fotoIds?.length || 0) > 0)
    .map((c) => c.fecha);

  let fotosDeClase = [];
  if (claseVista && claseVista.fotoIds?.length > 0) {
    const rawFotos = await storage.leerFotosDeClase(claseVista.id);
    fotosDeClase = rawFotos.map((f) => {
      const url = URL.createObjectURL(f.blob);
      appState.fotosCacheUrls.push(url);
      return { id: f.id, url, tipo: f.tipo };
    });
  }

  renderHojaClase(dom.hojaClase, {
    alumno,
    fechaVista: appState.fechaVista,
    clase: claseVista,
    fechasConClase,
    fotosDeClase,
    onCambiarFecha: (nuevaFecha) => {
      appState.fechaVista = nuevaFecha;
      renderAlumno();
    },
    onAbrirCamara: (fecha) => abrirModalFoto(alumno, fecha),
    onVerFotoLightbox: (foto) => abrirModalLightbox(foto),
    onBorrarFoto: async (clase, fotoId) => {
      await borrarFotoDeClase(clase, fotoId, storage);
      await recargarEstado();
      renderAlumno();
      mostrarToast("Foto quitada de la clase.", "ok", false);
    },
    onReintentarNotaPendiente: (clase, nota) => procesarNotaPendiente(alumno.id, nota),
    onBorrarNotaPendiente: async (clase, notaId) => {
      await eliminarNotaPendiente(clase, notaId, storage);
      await recargarEstado();
      renderAlumno();
    }
  });
}

/** Para los cambios que no pasan por Deshacer: descarta el anterior, que los pisaría. */
async function guardarSinDeshacer(ops) {
  await storage.aplicarCambiosAtomicos(ops);
  limpiarUndo();
}

// --- Ejecución directa (clics manuales en botones/mapa) ---
async function ejecutarAccionDirecta(acciones) {
  actualizarFechaSiCambioMedianoche();
  const prev = previsualizarLote(acciones, {
    estado: appState.estado,
    alumnoActivoId: appState.alumnoActivoId,
    fechaHoy: hoyLocal()
  });
  if (!prev.ok) {
    mostrarToast(prev.error, "aviso", false);
    return;
  }
  try {
    const res = await aplicarPlan(prev.plan, storage);
    await recargarEstado();
    if (res.navegacion?.tipo === "abrirAlumno") {
      seleccionarAlumno(res.navegacion.alumnoId);
    } else {
      if (res.volverAHoy) appState.fechaVista = hoyLocal();
      renderTodo();
    }
    mostrarToast(res.resumenTira, "ok", res.huboCambios);
  } catch (err) {
    mostrarToast(`No se pudo guardar (tus datos quedaron como estaban): ${err.message}`, "aviso", false);
  }
}

// --- Flujo de dictado -> IA -> Vista previa "Entendí esto" -> Confirmar -> Deshacer ---
/** Lo que hacen el botón Enviar y Enter. El alumno queda fijo desde este momento. */
async function enviarDesdeBarra() {
  if (appState.procesandoIA || appState.esperandoDictado) return;
  const origenId = appState.alumnoActivoId;
  if (dictado.grabando) {
    appState.esperandoDictado = true;
    await dictado.detenerYEsperar();
    appState.esperandoDictado = false;
  }

  const pend = appState.planPendiente;
  if (pend && pend.origenId !== origenId) {
    mostrarToast(`Primero confirmá o cancelá lo de ${pend.plan.alumnoNombre || "la vista previa"}.`, "aviso", false);
    return;
  }
  // Si es la corrección de una nota pendiente, la nota se borra recién al guardar
  await enviarDictado({ origenId, notaId: pend?.notaId || null });
}

async function enviarDictado({ origenId, notaId = null }) {
  if (appState.procesandoIA) return;
  actualizarFechaSiCambioMedianoche();

  const texto = leerBorrador(origenId).trim();
  if (!texto) return;

  // Atajo natural: "procesá lo pendiente"
  if (normalizarTexto(texto) === "procesa lo pendiente" || normalizarTexto(texto) === "procesar lo pendiente") {
    escribirBorrador(origenId, "");
    await procesarPendientesDeHoy(origenId);
    return;
  }

  appState.procesandoIA = true;
  dom.btnEnviar.disabled = true;
  dom.enviarLabel.textContent = "Pensando...";
  cerrarPreview();

  const apiKey = storage.leerLS(storage.LS_KEYS.API_KEY, "");
  const fechaHoy = hoyLocal();

  try {
    const resIA = await consultarGemini({
      apiKey,
      textoUsuario: texto,
      estado: appState.estado,
      alumnoActivoId: origenId,
      fechaHoy,
      historialChat: appState.historialChat.filter((m) => m.alumnoId === origenId)
    });

    // Desde acá puede haber otro alumno abierto: todo se resuelve con `origenId`, nunca con el que se ve
    if (!resIA.ok) {
      await guardarComoPendienteSiHayAlumno({ origenId, notaId, texto, mensaje: resIA.mensajeUsuario, fechaHoy });
      return;
    }

    const { acciones, respuesta, duda } = resIA.data;

    // Caso 1: Duda / ambigüedad -> abrir panel lateral, sin tocar datos
    if (duda) {
      agregarAlChat(origenId, { rol: "user", texto }, { rol: "duda", texto: duda });
      mostrarToast("La IA necesita una aclaración (mirá el panel derecho).", "aviso", false);
      return;
    }

    // Caso 2: Pregunta / consulta -> abrir panel lateral con la respuesta
    if (respuesta && (!acciones || acciones.length === 0)) {
      agregarAlChat(origenId, { rol: "user", texto }, { rol: "ai", texto: respuesta });
      vaciarBorradorUsado(origenId, texto);
      return;
    }

    // Caso 3: Acciones propuestas -> validar localmente TODO O NADA
    if (!acciones || acciones.length === 0) {
      await guardarComoPendienteSiHayAlumno({ origenId, notaId, texto, mensaje: "No entendí qué guardar: quedó como nota pendiente", fechaHoy });
      return;
    }

    const pend = { acciones, tablasCortas: resIA.tablasCortas, origenId, texto, fechaHoy, notaId };
    const prev = calcularPlan(pend);

    if (!prev.ok) {
      // Si falló la validación local (ej. ritmo que no existe), avisamos claro sin romper nada
      agregarAlChat(origenId, { rol: "user", texto }, { rol: "duda", texto: `No se aplicó nada: ${prev.error}` });
      mostrarToast(`No se aplicó nada: ${prev.error}`, "aviso", false);
      return;
    }

    // Si es solo abrir un alumno (navegación, no escribe datos), aplicar directo
    if (prev.plan.ops.length === 0 && prev.plan.navegacion && origenId === appState.alumnoActivoId) {
      vaciarBorradorUsado(origenId, texto);
      seleccionarAlumno(prev.plan.navegacion.alumnoId);
      mostrarToast(prev.plan.resumenHumano.join(" · "), "ok", false);
      return;
    }

    // Mostrar vista previa de 1 segundo: "Entendí esto → Confirmar"
    if (respuesta) agregarAlChat(origenId, { rol: "user", texto }, { rol: "ai", texto: respuesta });
    mostrarPreview({ ...pend, plan: prev.plan });
  } finally {
    appState.procesandoIA = false;
    dom.btnEnviar.disabled = false;
    dom.enviarLabel.textContent = "Enviar";
  }
}

/** Calcula los cambios con los datos de este momento, siempre para el alumno de origen. */
function calcularPlan(pend) {
  return previsualizarLote(pend.acciones, {
    estado: appState.estado,
    alumnoActivoId: pend.origenId,
    fechaHoy: pend.fechaHoy,
    tablasCortas: pend.tablasCortas,
    notaPendienteId: pend.notaId
  });
}

async function guardarComoPendienteSiHayAlumno({ origenId, notaId, texto, mensaje, fechaHoy }) {
  if (origenId) {
    // Si ya era una nota pendiente, sigue en su hoja tal como estaba
    if (!notaId) {
      await guardarNotaPendiente(origenId, texto, mensaje, appState.estado, storage, fechaHoy);
      await recargarEstado();
    }
    vaciarBorradorUsado(origenId, texto);
    if (origenId === appState.alumnoActivoId) {
      if (!notaId) appState.fechaVista = fechaHoy;
      renderAlumno();
    }
  }
  const deOtro = origenId && origenId !== appState.alumnoActivoId;
  mostrarToast(deOtro ? `${nombreAlumno(origenId)}: ${mensaje}` : mensaje, "aviso", false);
}

async function procesarPendientesDeHoy(origenId) {
  if (!origenId) {
    mostrarToast("Abrí primero al alumno que tiene notas pendientes.", "aviso", false);
    return;
  }
  const claseHoy = appState.estado.clases.find((c) => c.alumnoId === origenId && c.fecha === hoyLocal());
  const primera = claseHoy?.notasPendientes?.[0];
  if (!primera) {
    mostrarToast("No hay notas pendientes en la hoja de hoy.", "ok", false);
    return;
  }
  await procesarNotaPendiente(origenId, primera);
}

/** La nota queda en su hoja hasta que se confirma: recién ahí se borra, junto con lo que se guarda. */
async function procesarNotaPendiente(origenId, nota) {
  if (appState.procesandoIA || appState.esperandoDictado) return;
  if (appState.planPendiente || dictado.grabando) {
    mostrarToast("Primero terminá lo que tenés abierto abajo.", "aviso", false);
    return;
  }
  const enBarra = leerBorrador(origenId).trim();
  if (enBarra && enBarra !== nota.texto.trim()) {
    mostrarToast("Hay un texto sin enviar en la barra. Envialo o borralo, y volvé a procesar la nota.", "aviso", false);
    return;
  }
  escribirBorrador(origenId, nota.texto);
  await enviarDictado({ origenId, notaId: nota.id });
}

function mostrarPreview(pend) {
  appState.planPendiente = pend;
  limpiarNodo(dom.previewLista);
  for (const linea of pend.plan.resumenHumano) {
    dom.previewLista.appendChild(el("li", null, linea));
  }
  dom.previewCard.classList.remove("oculto");
  pintarEstadoPreview();
  // Sin foco si hay otro alumno abierto o el texto cambió: una tecla suelta no puede confirmar
  if (pend.origenId === appState.alumnoActivoId && previewVigente()) dom.btnPreviewConfirmar.focus();
}

/** La vista previa vale mientras la barra siga teniendo el mismo texto que se consultó. */
function previewVigente() {
  const pend = appState.planPendiente;
  return Boolean(pend) && leerBorrador(pend.origenId).trim() === pend.texto;
}

function pintarEstadoPreview() {
  const pend = appState.planPendiente;
  if (!pend) return;
  const vigente = previewVigente();
  const activo = nombreAlumno(appState.alumnoActivoId);
  const aclaracion = activo && pend.origenId !== appState.alumnoActivoId ? ` (ahora tenés abierto a ${activo})` : "";
  const para = pend.plan.alumnoNombre ? ` para ${pend.plan.alumnoNombre}` : "";
  dom.previewTitulo.textContent = vigente
    ? `Entendí esto${para}${aclaracion}:`
    : "Cambiaste el texto. Tocá Enter para volver a consultar.";
  dom.btnPreviewConfirmar.disabled = !vigente;
  dom.previewCard.classList.toggle("desactualizada", !vigente);
}

function cerrarPreview() {
  appState.planPendiente = null;
  dom.previewCard.classList.add("oculto");
  limpiarNodo(dom.previewLista);
}

async function confirmarPlanPendiente() {
  const pend = appState.planPendiente;
  if (!pend || appState.guardando || !previewVigente()) return;
  appState.guardando = true;

  try {
    // Los cambios se calculan de nuevo con lo que hay ahora: mientras la vista previa estaba abierta
    // se pudo sacar una foto o tocar otra cosa, y eso no se puede pisar
    await recargarEstado();
    const prev = calcularPlan(pend);
    if (!prev.ok) {
      mostrarToast(`No se guardó nada: ${prev.error}`, "aviso", false);
      return;
    }
    if (prev.plan.resumenHumano.join("\n") !== pend.plan.resumenHumano.join("\n")) {
      mostrarPreview({ ...pend, plan: prev.plan });
      mostrarToast("Algo cambió mientras tanto. Revisá la lista y confirmá de nuevo.", "aviso", false);
      return;
    }

    const res = await aplicarPlan(prev.plan, storage);
    cerrarPreview();
    vaciarBorradorUsado(pend.origenId, pend.texto);
    await recargarEstado();
    if (res.navegacion) {
      seleccionarAlumno(res.navegacion.alumnoId);
    } else {
      if (res.volverAHoy && pend.origenId === appState.alumnoActivoId) appState.fechaVista = hoyLocal();
      renderTodo();
    }
    mostrarToast(res.resumenTira, "ok", res.huboCambios);
  } catch (err) {
    mostrarToast(`No se pudo guardar. No se perdió nada: tu texto sigue en la barra. (${err.message})`, "aviso", false);
  } finally {
    appState.guardando = false;
  }
}

// --- Toast y Chat ---
function mostrarToast(texto, tipo = "ok", conDeshacer = false) {
  dom.toastTexto.textContent = texto;
  dom.toastTira.className = `toast-tira ${tipo === "ok" ? "toast-ok" : "toast-aviso"}`;
  dom.btnDeshacer.classList.toggle("oculto", !conDeshacer);
  dom.toastTira.classList.remove("oculto");
}

/** Suma mensajes al panel y lo abre. Cada uno recuerda de qué alumno es. */
function agregarAlChat(alumnoId, ...mensajes) {
  appState.historialChat.push(...mensajes.map((m) => ({ ...m, alumnoId })));
  appState.chatAbierto = true;
  renderChat();
}

function renderChat() {
  dom.panelChat.classList.toggle("oculto", !appState.chatAbierto);
  dom.btnChatToggle.classList.toggle("activo", appState.chatAbierto);
  if (!appState.chatAbierto) return;

  limpiarNodo(dom.chatMensajes);
  if (appState.historialChat.length === 0) {
    dom.chatMensajes.appendChild(
      el("div", { className: "chat-msg ai" }, "Haceme preguntas sobre el historial del alumno o dictá abajo. Por ejemplo: «¿Ya vimos algún tema de Maná?»")
    );
  } else {
    for (const m of appState.historialChat) {
      const cls = m.rol === "user" ? "chat-msg user" : m.rol === "duda" ? "chat-msg ai duda" : "chat-msg ai";
      const deOtro = m.alumnoId && m.alumnoId !== appState.alumnoActivoId;
      dom.chatMensajes.appendChild(el("div", { className: cls }, deOtro ? `${nombreAlumno(m.alumnoId)}: ${m.texto}` : m.texto));
    }
    dom.chatMensajes.scrollTop = dom.chatMensajes.scrollHeight;
  }
}

// --- Modales ---
function abrirModal(titulo, nodos) {
  dom.modalTitulo.textContent = titulo;
  limpiarNodo(dom.modalCuerpo);
  for (const n of nodos) if (n) dom.modalCuerpo.appendChild(n);
  dom.modalBackdrop.classList.remove("oculto");
}

function cerrarModal() {
  if (appState.streamCamara) {
    appState.streamCamara.getTracks().forEach((t) => t.stop());
    appState.streamCamara = null;
  }
  dom.modalBackdrop.classList.add("oculto");
  limpiarNodo(dom.modalCuerpo);
}

// Modal: Nuevo alumno
function abrirModalNuevoAlumno() {
  const inpNombre = el("input", { type: "text", placeholder: "Nombre del alumno", required: true });
  const selDia = el("select", null,
    ...DIAS_SEMANA.map((d) => el("option", { value: d.id, selected: appState.diaSeleccionado === d.id }, d.nombre)),
    el("option", { value: "esporadico", selected: appState.diaSeleccionado === "esporadico" }, "Esporádico")
  );
  const selDur = el("select", null,
    el("option", { value: "60", selected: true }, "1 hora (60 min)"),
    el("option", { value: "30" }, "Media hora (30 min)")
  );
  const selBat = el("select", null,
    el("option", { value: "" }, "Sin definir"),
    el("option", { value: "si" }, "Sí, tiene batería"),
    el("option", { value: "no" }, "No tiene batería")
  );
  const inpNac = el("input", { type: "text", placeholder: "Ej: 2013 (opcional)" });
  const inpPrev = el("input", { type: "text", placeholder: "Opcional, separadas por coma (ej: Flaca, Let It Be)" });

  const btnCrear = el("button", {
    type: "button",
    className: "btn-primario",
    onClick: async () => {
      const nombre = inpNombre.value.trim();
      if (!nombre) { inpNombre.focus(); return; }
      const repPrev = inpPrev.value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      cerrarModal();
      await ejecutarAccionDirecta([{
        tipo: "crearAlumno",
        nombreAlumno: nombre,
        dia: selDia.value,
        duracion: Number(selDur.value),
        bateriaEnCasa: selBat.value === "" ? undefined : selBat.value === "si",
        nacimiento: inpNac.value.trim(),
        repertorioPrevio: repPrev
      }]);
    }
  }, "Crear alumno");

  abrirModal("Nuevo alumno", [
    el("div", { className: "ficha-grid" },
      el("div", { className: "campo-box" }, el("label", null, "Nombre"), inpNombre),
      el("div", { className: "campo-box" }, el("label", null, "Día"), selDia),
      el("div", { className: "campo-box" }, el("label", null, "Duración"), selDur),
      el("div", { className: "campo-box" }, el("label", null, "Batería en casa"), selBat),
      el("div", { className: "campo-box" }, el("label", null, "Año nacimiento"), inpNac)
    ),
    el("div", { className: "campo-box" },
      el("label", null, "Canciones que ya sabía (cuaderno de papel)"),
      inpPrev
    ),
    el("div", { className: "fila-inline", style: "justify-content:flex-end" },
      el("button", { type: "button", className: "btn-secundario", onClick: cerrarModal }, "Cancelar"),
      btnCrear
    )
  ]);
  setTimeout(() => inpNombre.focus(), 50);
}

// Modal: Pedidos a sacar global
function abrirModalPedidosGlobal() {
  const listaWrap = el("div", { className: "extras-list" });
  const pintar = () => {
    limpiarNodo(listaWrap);
    const peds = [...appState.estado.pedidos].sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
    if (peds.length === 0) {
      listaWrap.appendChild(el("div", { className: "lista-vacia-msg" }, "No hay pedidos pendientes de sacar."));
      return;
    }
    for (const p of peds) {
      listaWrap.appendChild(
        el("div", { className: "extra-row" },
          el("div", null,
            el("strong", null, p.cancion),
            el("div", { className: "rep-meta" }, `${p.alumnoNombre || "General"} · ${formatearFechaCorta(p.fecha)}`)
          ),
          el("button", {
            type: "button",
            className: "btn-chico peligro",
            onClick: async () => {
              await ejecutarAccionDirecta([{ tipo: "quitarPedido", pedidoId: p.id }]);
              pintar();
            }
          }, "Quitar")
        )
      );
    }
  };
  pintar();

  const inpTema = el("input", { type: "text", placeholder: "Canción a sacar..." });
  const selAl = el("select", null,
    el("option", { value: "" }, "General (sin alumno)"),
    ...appState.estado.alumnos
      .filter((a) => a.estado !== "archivado")
      .map((a) => el("option", { value: a.id, selected: a.id === appState.alumnoActivoId }, a.nombre))
  );
  const btnSumar = el("button", {
    type: "button",
    className: "btn-primario",
    onClick: async () => {
      const t = inpTema.value.trim();
      if (!t) return;
      await ejecutarAccionDirecta([{ tipo: "agregarPedido", tituloCancion: t, alumnoId: selAl.value || null }]);
      inpTema.value = "";
      pintar();
    }
  }, "+ Sumar pedido");

  abrirModal("Pedidos de canciones a sacar", [
    el("div", { className: "fila-inline" }, inpTema, selAl, btnSumar),
    listaWrap
  ]);
}

// Modal: Ajustes, API Key gratuita de Gemini y Backup/Restauración
function abrirModalAjustes() {
  const keyActual = storage.leerLS(storage.LS_KEYS.API_KEY, "");
  const inpKey = el("input", {
    type: "password",
    value: keyActual,
    placeholder: "Pegá acá tu API key gratuita de Google AI Studio..."
  });
  const msgKey = el("div");

  const btnGuardarKey = el("button", {
    type: "button",
    className: "btn-primario",
    onClick: () => {
      storage.escribirLS(storage.LS_KEYS.API_KEY, inpKey.value.trim());
      limpiarNodo(msgKey);
      msgKey.appendChild(el("div", { className: "msg-estado-ok" }, "Clave guardada solo en esta computadora (nunca sale en los backups)."));
    }
  }, "Guardar clave");

  const btnProbarKey = el("button", {
    type: "button",
    className: "btn-secundario",
    onClick: async () => {
      const k = inpKey.value.trim();
      storage.escribirLS(storage.LS_KEYS.API_KEY, k);
      limpiarNodo(msgKey);
      msgKey.appendChild(el("div", { className: "msg-estado-aviso" }, "Probando conexión con Google AI Studio..."));
      const r = await probarConexionGemini(k);
      limpiarNodo(msgKey);
      msgKey.appendChild(el("div", { className: r.ok ? "msg-estado-ok" : "msg-estado-err" }, r.mensaje));
    }
  }, "Probar conexión");

  // Backup
  const ultimoBkp = appState.estado.config.ultimoBackup || storage.leerLS(storage.LS_KEYS.ULTIMO_BACKUP, "");
  const diasBkp = diasDesde(ultimoBkp);
  const txtBackup = diasBkp === null
    ? "Todavía no descargaste ningún backup."
    : diasBkp === 0
      ? "Último respaldo: hoy."
      : `Último respaldo: hace ${diasBkp} día${diasBkp === 1 ? "" : "s"}.`;

  const msgBkp = el("div");
  const btnExportar = el("button", {
    type: "button",
    className: "btn-primario",
    onClick: async () => {
      const info = await storage.descargarBackupJSON();
      await recargarEstado();
      limpiarNodo(msgBkp);
      msgBkp.appendChild(
        el("div", { className: "msg-estado-ok" },
          `Backup descargado: ${info.nombre} (${info.conteos.alumnos} alumnos, ${info.conteos.clases} clases, ${info.conteos.marcas} marcas, ${info.conteos.fotos} fotos).`
        )
      );
    }
  }, "⬇ Descargar backup (.json)");

  // Restauración en 3 pasos
  const inpFile = el("input", { type: "file", accept: ".json,application/json", style: "display:none" });
  const zonaRestaurar = el("div");
  const btnElegirFile = el("button", {
    type: "button",
    className: "btn-secundario",
    onClick: () => inpFile.click()
  }, "⬆ Restaurar desde backup (.json)");

  inpFile.onchange = async () => {
    const file = inpFile.files?.[0];
    if (!file) return;
    const texto = await file.text();
    const val = storage.validarBackupJSON(texto, appState.estado);
    limpiarNodo(zonaRestaurar);

    if (!val.ok) {
      zonaRestaurar.appendChild(el("div", { className: "msg-estado-err" }, `Archivo rechazado (tus datos actuales siguen intactos): ${val.error}`));
      inpFile.value = "";
      return;
    }

    const r = val.resumen;
    const avisos = [
      r.esMasViejo && `Este backup llega hasta el ${formatearFechaCorta(r.ultimaFechaBackup)}, pero tus datos actuales llegan al ${formatearFechaCorta(r.ultimaFechaActual)}.`,
      r.pierde.length > 0 && `Vas a quedar con menos que ahora (${r.pierde.join(", ")}).`
    ].filter(Boolean);
    const avisoPerdida = avisos.length > 0
      ? el("div", { className: "msg-estado-aviso" }, `Atención: ${avisos.join(" ")}`)
      : null;

    const btnConfirmarRestaurar = el("button", {
      type: "button",
      className: "btn-confirmar",
      onClick: async () => {
        btnConfirmarRestaurar.disabled = true;
        try {
          const copiaPrevia = await storage.restaurarBackupAtomico(val.backup);
          limpiarUndo();
          cerrarPreview();
          await recargarEstado();
          cambiarAlumnoActivo(null);
          appState.panelAbierto = null;
          cerrarModal();
          renderTodo();
          mostrarToast(`Backup restaurado.${copiaPrevia ? ` Lo que tenías antes quedó en tus descargas: ${copiaPrevia}` : ""}`, "ok", false);
        } catch (err) {
          limpiarNodo(zonaRestaurar);
          zonaRestaurar.appendChild(el("div", { className: "msg-estado-err" }, `Error al restaurar (datos intactos): ${err.message}`));
        }
      }
    }, "Sí, reemplazar todo con este backup");

    zonaRestaurar.appendChild(
      el("div", { className: "seccion-modal", style: "margin-top:8px" },
        el("strong", null, "Backup válido — Revisá antes de confirmar:"),
        el("div", { className: "rep-meta" },
          `Contiene ${r.conteos.alumnos} alumnos, ${r.conteos.clases} clases, ${r.conteos.marcas} marcas, ${r.conteos.canciones} canciones, ${r.conteos.pedidos} pedidos y ${r.conteos.fotos} fotos.`
        ),
        avisoPerdida,
        el("div", { className: "rep-meta" }, "Antes de reemplazar, se descarga una copia de lo que tenés ahora."),
        el("div", { className: "fila-inline" },
          btnConfirmarRestaurar,
          el("button", { type: "button", className: "btn-secundario", onClick: () => limpiarNodo(zonaRestaurar) }, "Cancelar")
        )
      )
    );
    inpFile.value = "";
  };

  abrirModal("Ajustes y Backup", [
    el("div", { className: "seccion-modal" },
      el("h3", null, "Motor de IA gratuito (Google AI Studio)"),
      el("div", { className: "rep-meta" }, `Modelo configurado: ${GEMINI_MODEL} (nivel gratuito sin tarjeta; editable en 1 línea de data/reglas-ia.js).`),
      el("div", { className: "fila-inline" }, inpKey, btnGuardarKey, btnProbarKey),
      msgKey
    ),
    el("div", { className: "seccion-modal" },
      el("h3", null, "Copias de seguridad (JSON)"),
      el("div", { className: "rep-meta" }, txtBackup),
      el("div", { className: "rep-meta" }, `Almacenamiento persistente del navegador: ${appState.persistenciaConcedida ? "Concedido ✓" : "Estándar (recordá hacer backup seguido)"} · Catálogo: ${appState.estado.canciones.length} canciones.`),
      el("div", { className: "fila-inline" }, btnExportar, btnElegirFile, inpFile),
      msgBkp,
      zonaRestaurar
    )
  ]);
}

// Modal: Foto por webcam (guardada SIN espejar) o archivo
function abrirModalFoto(alumno, fecha) {
  const video = el("video", { className: "webcam-video oculto", autoplay: true, playsinline: true });
  const msg = el("div");
  const btnCapturar = el("button", { type: "button", className: "btn-confirmar oculto" }, "📸 Capturar foto");
  const inpUpload = el("input", { type: "file", accept: "image/*", style: "display:none" });

  const guardarImagen = async (source) => {
    try {
      const { blob, tipo } = await comprimirImagenWebP(source, 1600, 0.72);
      await agregarFotoAClase(alumno.id, fecha, blob, tipo, appState.estado, storage);
      await recargarEstado();
      cerrarModal();
      renderAlumno();
      mostrarToast("Foto guardada en la clase.", "ok", false);
    } catch (err) {
      limpiarNodo(msg);
      msg.appendChild(el("div", { className: "msg-estado-err" }, `No se pudo guardar la foto: ${err.message}`));
    }
  };

  btnCapturar.onclick = () => guardarImagen(video);
  inpUpload.onchange = () => {
    const f = inpUpload.files?.[0];
    if (f) guardarImagen(f);
  };

  const btnActivarCam = el("button", {
    type: "button",
    className: "btn-primario",
    onClick: async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        appState.streamCamara = stream;
        video.srcObject = stream;
        video.classList.remove("oculto");
        btnCapturar.classList.remove("oculto");
        limpiarNodo(msg);
      } catch {
        limpiarNodo(msg);
        msg.appendChild(el("div", { className: "msg-estado-err" }, "No se pudo abrir la cámara. Podés subir una imagen desde la computadora."));
      }
    }
  }, "Activar webcam");

  abrirModal(`Agregar foto · ${formatearFechaCorta(fecha)}`, [
    el("div", { className: "rep-meta" }, "La foto de la webcam se guarda sin espejar para que cualquier ritmo escrito a mano se lea al derecho."),
    el("div", { className: "fila-inline" },
      btnActivarCam,
      el("button", { type: "button", className: "btn-secundario", onClick: () => inpUpload.click() }, "Subir archivo de imagen"),
      inpUpload
    ),
    video,
    btnCapturar,
    msg
  ]);
}

function abrirModalLightbox(foto) {
  abrirModal("Foto de clase", [
    el("img", { className: "lightbox-img", src: foto.url, alt: "Foto ampliada" })
  ]);
}

// Arranque
iniciar().catch((err) => {
  console.error(err);
  mostrarToast(`Error al iniciar el cuaderno: ${err.message}`, "aviso", false);
});
