// Render de la hoja del día / historial, el desplegable Repertorio y el desplegable Ficha.
// Reglas estrictas: sin botón Editar en la hoja; fucsia exclusivo para canciones nuevas;
// tarjetas dinámicas (solo se dibujan si tienen contenido); todo texto vía textContent.

import { calcularRepertorioAlumno } from "./acciones.js";
import { urlMetodoParaRef } from "./metodo-helper.js";
import {
  el,
  formatearFechaCorta,
  formatearFechaHumana,
  hoyLocal,
  limpiarNodo,
  normalizarTexto
} from "./utils.js";

const BLOQUES_ORDEN = [
  { id: "actividades", titulo: "Actividades" },
  { id: "repertorio", titulo: "Repertorio" },
  { id: "ritmos", titulo: "Ritmos" },
  { id: "breaks", titulo: "Breaks / Fills" },
  { id: "tecnica", titulo: "Técnica" }
];

export function renderHojaClase(container, {
  alumno,
  fechaVista,
  clase,
  fechasConClase,
  fotosDeClase,
  onCambiarFecha,
  onAbrirCamara,
  onVerFotoLightbox,
  onBorrarFoto,
  onReintentarNotaPendiente,
  onBorrarNotaPendiente
}) {
  limpiarNodo(container);

  const hoy = hoyLocal();
  const esHoy = fechaVista === hoy;

  // Fechas disponibles para navegar atrás y adelante
  const fechasAnteriores = fechasConClase.filter((f) => f < fechaVista).sort();
  const fechaAnterior = fechasAnteriores.length ? fechasAnteriores[fechasAnteriores.length - 1] : null;
  const fechasPosteriores = fechasConClase.filter((f) => f > fechaVista && f <= hoy).sort();
  const fechaSiguiente = fechasPosteriores.length
    ? fechasPosteriores[0]
    : (!esHoy ? hoy : null);

  // Barra de navegación temporal de la hoja
  const nav = el("div", { className: "hoja-nav" },
    el("div", { className: "hoja-nav-izq" },
      el("button", {
        type: "button",
        className: "btn-nav-clase",
        disabled: !fechaAnterior,
        onClick: () => fechaAnterior && onCambiarFecha(fechaAnterior)
      }, "← Clase anterior"),
      el("span", { className: `hoja-fecha-titulo${esHoy ? "" : " es-pasada"}` }, formatearFechaHumana(fechaVista)),
      !esHoy && fechaSiguiente && fechaSiguiente !== hoy
        ? el("button", {
            type: "button",
            className: "btn-nav-clase",
            onClick: () => onCambiarFecha(fechaSiguiente)
          }, "Siguiente →")
        : null,
      !esHoy
        ? el("button", {
            type: "button",
            className: "btn-volver-hoy",
            onClick: () => onCambiarFecha(hoy)
          }, "Ir a hoy")
        : null
    ),
    el("button", {
      type: "button",
      className: "btn-nav-clase",
      title: "Sacar foto con webcam o subir imagen a esta clase",
      onClick: () => onAbrirCamara(fechaVista)
    }, "📷 Foto")
  );
  container.appendChild(nav);

  const items = clase?.items || [];
  const proxima = clase?.proximaClase || "";
  const pendientes = clase?.notasPendientes || [];
  const fotos = fotosDeClase || [];

  const estaVacia = items.length === 0 && !proxima && pendientes.length === 0 && fotos.length === 0;
  if (estaVacia) {
    container.appendChild(
      el("div", { className: "hoja-vacia-card" },
        el("h3", null, esHoy ? "Hoja de hoy lista" : "Sin anotaciones en esta fecha"),
        el("p", null, esHoy
          ? `Tocá «Dictar» abajo para anotar lo que trabajen hoy con ${alumno.nombre}, o tocá «← Clase anterior» para repasar la última clase.`
          : "Usá las flechas de arriba para recorrer otras fechas."
        )
      )
    );
    return;
  }

  const grid = el("div", { className: "clase-cards-grid" });

  // 1) Tarjetas dinámicas por bloque (solo las que tienen contenido)
  for (const b of BLOQUES_ORDEN) {
    const subItems = items.filter((it) => it.bloque === b.id);
    if (subItems.length === 0) continue;

    const ul = el("ul", { className: "clase-items-list" });
    for (const it of subItems) {
      if (b.id === "repertorio") {
        const esNueva = Boolean(it.nueva);
        const izq = el("div", { className: "clase-item-izq" },
          esNueva ? el("span", { className: "badge-cancion-nueva" }, "NUEVA") : null,
          el("span", null, it.texto),
          it.artista ? el("span", { className: "item-artista" }, `— ${it.artista}`) : null,
          it.nota ? el("span", { className: "item-nota-inline" }, `(${it.nota})`) : null
        );
        ul.appendChild(el("li", { className: `clase-item${esNueva ? " item-cancion-nueva" : ""}` }, izq));
      } else {
        const urlM = it.ref ? urlMetodoParaRef(it.ref) : null;
        const izq = el("div", { className: "clase-item-izq" },
          it.nuevo ? el("span", { className: `badge-nuevo-bloque badge-nuevo-${b.id}` }, "NUEVO") : null,
          el("span", null, it.texto),
          it.nota ? el("span", { className: "item-nota-inline" }, `(${it.nota})`) : null
        );

        const der = el("div", { className: "en-proceso-acciones" },
          it.estadoMetodo === "bien"
            ? el("span", { className: "estado-pill bien" }, "✓ Sale bien")
            : it.estadoMetodo === "proceso"
              ? el("span", { className: "estado-pill proceso" }, "◐ En proceso")
              : null,
          urlM
            ? el("a", {
                className: "link-metodo-mini",
                href: urlM,
                target: "_blank",
                rel: "noopener noreferrer"
              }, "↗ Método")
            : null
        );

        ul.appendChild(el("li", { className: "clase-item" }, izq, der));
      }
    }

    grid.appendChild(
      el("div", { className: `clase-card clase-card-${b.id}` },
        el("h3", { className: "clase-card-titulo" }, b.titulo),
        ul
      )
    );
  }

  // 2) Próxima clase
  if (proxima) {
    grid.appendChild(
      el("div", { className: "clase-card clase-card-proxima" },
        el("h3", { className: "clase-card-titulo" }, "Próxima clase"),
        el("p", { className: "proxima-texto" }, proxima)
      )
    );
  }

  // 3) Notas pendientes (red de seguridad cuando falló IA/internet)
  if (pendientes.length > 0) {
    const listaPend = el("div", { className: "clase-items-list" });
    for (const np of pendientes) {
      listaPend.appendChild(
        el("div", { className: "nota-pendiente-row" },
          el("div", null,
            el("div", { className: "nota-pendiente-txt" }, np.texto),
            np.motivo ? el("div", { className: "nota-pendiente-motivo" }, np.motivo) : null
          ),
          el("div", { className: "nota-pendiente-btns" },
            el("button", {
              type: "button",
              className: "btn-chico verde",
              onClick: () => onReintentarNotaPendiente(clase, np)
            }, "Procesar con IA"),
            el("button", {
              type: "button",
              className: "btn-chico peligro",
              onClick: () => onBorrarNotaPendiente(clase, np.id)
            }, "Borrar")
          )
        )
      );
    }
    grid.appendChild(
      el("div", { className: "clase-card clase-card-pendientes" },
        el("h3", { className: "clase-card-titulo" }, `Notas pendientes de procesar (${pendientes.length})`),
        listaPend
      )
    );
  }

  // 4) Fotos al pie de la hoja
  if (fotos.length > 0) {
    const fGrid = el("div", { className: "fotos-grid" });
    for (const f of fotos) {
      const wrap = el("div", { className: "foto-thumb-wrap" },
        el("img", {
          src: f.url,
          alt: `Foto de clase ${fechaVista}`,
          onClick: () => onVerFotoLightbox(f)
        }),
        el("button", {
          type: "button",
          className: "foto-thumb-del",
          title: "Quitar foto",
          onClick: (ev) => {
            ev.stopPropagation();
            onBorrarFoto(clase, f.id);
          }
        }, "✕")
      );
      fGrid.appendChild(wrap);
    }
    grid.appendChild(
      el("div", { className: "clase-card" },
        el("h3", { className: "clase-card-titulo" }, `Fotos (${fotos.length})`),
        fGrid
      )
    );
  }

  container.appendChild(grid);
}

export function renderPanelRepertorio(container, {
  alumno,
  clasesAlumno,
  canciones,
  pedidosAlumno,
  onAgregarCancionHoy,
  onAgregarPedido,
  onQuitarPedido,
  onCerrar
}) {
  limpiarNodo(container);
  const cancionesMap = new Map(canciones.map((c) => [c.id, c]));
  const repertorio = calcularRepertorioAlumno(alumno, clasesAlumno, cancionesMap);

  let filtro = "";
  const inpBuscar = el("input", {
    type: "text",
    placeholder: "Filtrar canciones del alumno...",
    onInput: (ev) => {
      filtro = normalizarTexto(ev.target.value);
      pintarLista();
    }
  });

  container.appendChild(
    el("div", { className: "panel-cabecera" },
      el("h2", null, `Repertorio de ${alumno.nombre} (${repertorio.length})`),
      el("div", { className: "panel-cabecera-acciones" },
        inpBuscar,
        el("button", {
          type: "button",
          className: "btn-cerrar-x",
          "aria-label": "Cerrar Repertorio",
          onClick: onCerrar
        }, "✕")
      )
    )
  );

  const gridWrap = el("div");
  container.appendChild(gridWrap);

  const pintarLista = () => {
    limpiarNodo(gridWrap);
    const filtradas = filtro
      ? repertorio.filter((r) => normalizarTexto(`${r.titulo} ${r.artista}`).includes(filtro))
      : repertorio;

    if (filtradas.length === 0) {
      gridWrap.appendChild(el("div", { className: "lista-vacia-msg" },
        repertorio.length === 0
          ? "Todavía no tiene canciones registradas."
          : "No hay canciones que coincidan con la búsqueda."
      ));
      return;
    }

    const grid = el("div", { className: "repertorio-grid" });
    for (const r of filtradas) {
      const meta = r.previo
        ? (r.ultimaFecha ? `Previo · Última: ${formatearFechaCorta(r.ultimaFecha)}` : "Repertorio previo")
        : `Primera vez: ${formatearFechaCorta(r.primeraFecha)}${r.veces > 1 ? ` · ${r.veces} clases` : ""}`;
      grid.appendChild(
        el("div", { className: "rep-item" },
          el("div", { className: "rep-titulo" }, r.titulo),
          r.artista ? el("div", { className: "rep-meta" }, r.artista) : null,
          el("div", { className: "rep-meta" }, meta)
        )
      );
    }
    gridWrap.appendChild(grid);
  };
  pintarLista();

  // Acciones rápidas manuales: sumar canción a hoy / pedir canción
  const datalistId = "datalist-catalogo-rep";
  const dl = el("datalist", { id: datalistId });
  for (const c of canciones) {
    dl.appendChild(el("option", { value: c.titulo }));
  }

  const inpTema = el("input", {
    type: "text",
    list: datalistId,
    placeholder: "Elegí o escribí una canción..."
  });
  const btnSumarHoy = el("button", {
    type: "button",
    className: "btn-primario",
    onClick: () => {
      const t = inpTema.value.trim();
      if (!t) return;
      onAgregarCancionHoy(t);
      inpTema.value = "";
    }
  }, "+ Anotar en clase de hoy");

  const btnPedir = el("button", {
    type: "button",
    className: "btn-secundario",
    onClick: () => {
      const t = inpTema.value.trim();
      if (!t) return;
      onAgregarPedido(t);
      inpTema.value = "";
    }
  }, "♪ Sumar a Pedidos");

  container.appendChild(
    el("div", { className: "extras-box" },
      dl,
      el("h3", { className: "mapa-categoria-titulo" }, "Carga rápida"),
      el("div", { className: "fila-inline" }, inpTema, btnSumarHoy, btnPedir)
    )
  );

  // Pedidos pendientes de este alumno
  if (pedidosAlumno.length > 0) {
    const pList = el("div", { className: "extras-list" });
    for (const p of pedidosAlumno) {
      pList.appendChild(
        el("div", { className: "extra-row" },
          el("span", null, el("strong", null, p.cancion), ` (pedido el ${formatearFechaCorta(p.fecha)})`),
          el("button", {
            type: "button",
            className: "btn-chico peligro",
            onClick: () => onQuitarPedido(p.id)
          }, "Quitar")
        )
      );
    }
    container.appendChild(
      el("div", { className: "extras-box" },
        el("h3", { className: "mapa-categoria-titulo" }, `Pedidos a sacar de ${alumno.nombre}`),
        pList
      )
    );
  }
}

export function renderPanelFicha(container, {
  alumno,
  canciones,
  onGuardarFicha,
  onAgregarRepertorioPrevio,
  onQuitarRepertorioPrevio,
  onAgregarDatoCurioso,
  onQuitarDatoCurioso,
  onCambiarDia,
  onToggleArchivar,
  onCerrar
}) {
  limpiarNodo(container);
  const f = alumno.ficha || {};
  const cancionesMap = new Map(canciones.map((c) => [c.id, c]));

  container.appendChild(
    el("div", { className: "panel-cabecera" },
      el("h2", null, `Ficha · ${alumno.nombre}`),
      el("div", { className: "panel-cabecera-acciones" },
        el("button", {
          type: "button",
          className: "btn-chico",
          onClick: onToggleArchivar
        }, alumno.estado === "archivado" ? "Reactivar alumno" : "Archivar alumno"),
        el("button", {
          type: "button",
          className: "btn-cerrar-x",
          "aria-label": "Cerrar Ficha",
          onClick: onCerrar
        }, "✕")
      )
    )
  );

  const selDia = el("select", null,
    el("option", { value: "lun", selected: alumno.dia === "lun" }, "Lunes"),
    el("option", { value: "mar", selected: alumno.dia === "mar" }, "Martes"),
    el("option", { value: "mie", selected: alumno.dia === "mie" }, "Miércoles"),
    el("option", { value: "jue", selected: alumno.dia === "jue" }, "Jueves"),
    el("option", { value: "vie", selected: alumno.dia === "vie" }, "Viernes"),
    el("option", { value: "esporadico", selected: alumno.dia === "esporadico" }, "Esporádico")
  );
  selDia.onchange = () => onCambiarDia(selDia.value);

  const selDur = el("select", null,
    el("option", { value: "60", selected: (f.duracion || 60) === 60 }, "1 hora (60 min)"),
    el("option", { value: "30", selected: f.duracion === 30 }, "Media hora (30 min)")
  );

  const selBat = el("select", null,
    el("option", { value: "", selected: f.bateriaEnCasa === null || f.bateriaEnCasa === undefined }, "Sin definir"),
    el("option", { value: "si", selected: f.bateriaEnCasa === true }, "Sí, tiene batería"),
    el("option", { value: "no", selected: f.bateriaEnCasa === false }, "No tiene batería")
  );

  const inpNac = el("input", { type: "text", value: f.nacimiento || "", placeholder: "Ej: 2013" });
  const inpCumple = el("input", { type: "text", value: f.cumpleanos || "", placeholder: "Ej: 15 de junio" });
  const inpNivel = el("input", { type: "text", value: f.nivelInicial || "", placeholder: "Ej: Nunca tocó / Intermedio" });
  const inpHist = el("textarea", { rows: "2", placeholder: "Recorrido previo, objetivos..." }, f.historia || "");

  const btnGuardar = el("button", {
    type: "button",
    className: "btn-primario",
    onClick: () => {
      onGuardarFicha({
        duracion: Number(selDur.value),
        bateriaEnCasa: selBat.value === "" ? null : selBat.value === "si",
        nacimiento: inpNac.value.trim(),
        cumpleanos: inpCumple.value.trim(),
        nivelInicial: inpNivel.value.trim(),
        historia: inpHist.value.trim()
      });
    }
  }, "Guardar datos de ficha");

  container.appendChild(
    el("div", { className: "ficha-grid" },
      el("div", { className: "campo-box" }, el("label", null, "Día de clase"), selDia),
      el("div", { className: "campo-box" }, el("label", null, "Duración"), selDur),
      el("div", { className: "campo-box" }, el("label", null, "Batería en casa"), selBat),
      el("div", { className: "campo-box" }, el("label", null, "Año de nacimiento"), inpNac),
      el("div", { className: "campo-box" }, el("label", null, "Cumpleaños"), inpCumple),
      el("div", { className: "campo-box" }, el("label", null, "Nivel inicial"), inpNivel)
    )
  );
  container.appendChild(
    el("div", { className: "campo-box", style: "margin-bottom:12px" },
      el("label", null, "Historia / Observaciones"),
      inpHist
    )
  );
  container.appendChild(btnGuardar);

  // Datos curiosos
  const curiosos = Array.isArray(f.datosCuriosos) ? f.datosCuriosos : [];
  const ulCur = el("ul", { className: "datos-curiosos-list" });
  if (curiosos.length === 0) {
    ulCur.appendChild(el("li", { className: "rep-meta" }, "Todavía no hay datos curiosos cargados (bandas favoritas, intereses, etc.)."));
  } else {
    for (const d of curiosos) {
      ulCur.appendChild(
        el("li", { className: "dato-curioso-item" },
          el("span", null, d.texto),
          el("button", {
            type: "button",
            className: "btn-chico peligro",
            onClick: () => onQuitarDatoCurioso(d.id)
          }, "Quitar")
        )
      );
    }
  }
  const inpCur = el("input", { type: "text", placeholder: "Ej: Le encanta Nirvana, se compró palillos 7A..." });
  container.appendChild(
    el("div", { className: "extras-box" },
      el("h3", { className: "mapa-categoria-titulo" }, "Datos curiosos"),
      ulCur,
      el("div", { className: "fila-inline" },
        inpCur,
        el("button", {
          type: "button",
          className: "btn-secundario",
          onClick: () => {
            const t = inpCur.value.trim();
            if (!t) return;
            onAgregarDatoCurioso(t);
            inpCur.value = "";
          }
        }, "+ Agregar dato")
      )
    )
  );

  // Repertorio previo (alumnos que vienen del cuaderno de papel)
  const prevIds = Array.isArray(f.repertorioPrevio) ? f.repertorioPrevio : [];
  const prevChips = el("div", { className: "tiles-grid", style: "margin:8px 0 10px" });
  if (prevIds.length === 0) {
    prevChips.appendChild(el("span", { className: "rep-meta" }, "Ninguna canción previa cargada."));
  } else {
    for (const cid of prevIds) {
      const s = cancionesMap.get(cid);
      prevChips.appendChild(
        el("span", { className: "estado-pill nada" },
          s ? s.titulo : cid,
          " ",
          el("button", {
            type: "button",
            style: "border:none;background:none;cursor:pointer;font-weight:900;color:#4B5563",
            onClick: () => onQuitarRepertorioPrevio(cid)
          }, "×")
        )
      );
    }
  }
  const dlId = "datalist-previo-ficha";
  const dl = el("datalist", { id: dlId });
  for (const c of canciones) dl.appendChild(el("option", { value: c.titulo }));
  const inpPrev = el("input", { type: "text", list: dlId, placeholder: "Canción que ya sabía del cuaderno de papel..." });

  container.appendChild(
    el("div", { className: "extras-box" },
      dl,
      el("h3", { className: "mapa-categoria-titulo" }, "Repertorio previo (no cuenta como canción nueva)"),
      prevChips,
      el("div", { className: "fila-inline" },
        inpPrev,
        el("button", {
          type: "button",
          className: "btn-secundario",
          onClick: () => {
            const t = inpPrev.value.trim();
            if (!t) return;
            onAgregarRepertorioPrevio(t);
            inpPrev.value = "";
          }
        }, "+ Sumar al repertorio previo")
      )
    )
  );
}
