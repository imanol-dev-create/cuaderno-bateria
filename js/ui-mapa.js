// Render interactivo del Mapa de Materia Prima (espejo de los 32 módulos del Método + Extras).
// Dibujo bajo demanda al abrir cada módulo, herencia de 3 niveles, botón "Ver en el Método" y edición táctil.

import { METODO_DATA } from "../data/metodo-etapas.js";
import {
  contarProgresoGrupo,
  contarProgresoModulo,
  etiquetaLegibleRef,
  listarEnProceso,
  modulosById,
  nombreModuloConNumero,
  obtenerEstadoEfectivo,
  refDeModulo,
  urlMetodoParaRef
} from "./metodo-helper.js";
import { el, generarId, limpiarNodo } from "./utils.js";

const SIMBOLO_ESTADO = { nada: "○", proceso: "◐", bien: "✓" };

export function renderMapaMateriaPrima(container, {
  alumno,
  marcasAlumnoMap,
  ocultarNotas,
  estadoUI,
  onToggleOcultarNotas,
  onGuardarMarca,
  onMarcarModuloOGrupo,
  onMarcarBloqueLista,
  onCerrar
}) {
  limpiarNodo(container);

  const enProceso = listarEnProceso(marcasAlumnoMap);

  // Cabecera del desplegable
  const header = el("div", { className: "panel-cabecera" },
    el("h2", null, `Materia Prima · ${alumno.nombre}`),
    el("div", { className: "panel-cabecera-acciones" },
      el("button", {
        type: "button",
        className: "btn-chico",
        onClick: onToggleOcultarNotas
      }, ocultarNotas ? "Mostrar aclaraciones" : "Ocultar aclaraciones"),
      el("button", {
        type: "button",
        className: "btn-cerrar-x",
        "aria-label": "Cerrar Materia Prima",
        onClick: onCerrar
      }, "✕")
    )
  );
  container.appendChild(header);

  // 1) Resumen superior: lo que está En proceso ahora con sus aclaraciones
  if (enProceso.length > 0) {
    const listaProc = el("div", { className: "mapa-en-proceso-list" });
    for (const item of enProceso) {
      const info = el("div", { className: "en-proceso-info" },
        el("span", null, `◐ ${item.etiqueta}`)
      );
      if (!ocultarNotas) {
        if (item.nota) {
          info.appendChild(el("span", { className: "en-proceso-nota" }, `(${item.nota})`));
        } else {
          info.appendChild(el("span", { className: "en-proceso-falta-nota" }, "falta aclaración"));
        }
      }

      const acciones = el("div", { className: "en-proceso-acciones" },
        item.urlMetodo
          ? el("a", {
              className: "link-metodo-mini",
              href: item.urlMetodo,
              target: "_blank",
              rel: "noopener noreferrer"
            }, "↗ Ver en el Método")
          : null,
        el("button", {
          type: "button",
          className: "btn-chico verde",
          onClick: () => onGuardarMarca(item.ref, "bien", item.nota, item.esExtra ? item.etiqueta : null)
        }, "✓ Sale bien")
      );

      listaProc.appendChild(el("div", { className: "en-proceso-row" }, info, acciones));
    }

    container.appendChild(
      el("div", { className: "mapa-en-proceso-box" },
        el("h3", { className: "mapa-en-proceso-titulo" }, `En proceso ahora (${enProceso.length})`),
        listaProc
      )
    );
  }

  // 2) Las 8 categorías y 32 módulos en su orden exacto
  for (const cat of METODO_DATA.categorias) {
    const grid = el("div", { className: "mapa-modulos-grid" });

    for (const modId of cat.modulos) {
      const mod = modulosById.get(modId);
      if (!mod) continue;

      const prog = contarProgresoModulo(mod, marcasAlumnoMap);
      const abierto = estadoUI.moduloAbiertoId === mod.id;

      let claseCard = "modulo-card";
      if (abierto) claseCard += " abierto";
      if (prog.todoBien) claseCard += " todo-bien";
      else if (prog.proceso > 0) claseCard += " con-proceso";

      let resumenTxt = "Sin ver";
      if (prog.todoBien) {
        resumenTxt = `✓ Todo bien (${prog.total})`;
      } else if (prog.bien > 0 || prog.proceso > 0) {
        const partes = [];
        if (prog.bien > 0) partes.push(`${prog.bien}/${prog.total} bien`);
        if (prog.proceso > 0) partes.push(`${prog.proceso} en proceso`);
        resumenTxt = partes.join(" · ");
      }

      const headBtn = el("button", {
        type: "button",
        className: "modulo-header-btn",
        "aria-expanded": abierto ? "true" : "false",
        onClick: () => {
          estadoUI.moduloAbiertoId = abierto ? null : mod.id;
          estadoUI.grupoAbiertoRef = null;
          estadoUI.refEditando = null;
          renderMapaMateriaPrima(container, {
            alumno, marcasAlumnoMap, ocultarNotas, estadoUI,
            onToggleOcultarNotas, onGuardarMarca, onMarcarModuloOGrupo, onMarcarBloqueLista, onCerrar
          });
        }
      },
        el("div", { className: "modulo-header-izq" },
          mod.num ? el("span", { className: "modulo-num" }, String(mod.num)) : null,
          el("span", { className: "modulo-nombre" }, mod.nombre)
        ),
        el("span", { className: "modulo-resumen" }, resumenTxt)
      );

      const card = el("div", { className: claseCard }, headBtn);

      // Dibujo bajo demanda solo cuando el módulo está abierto
      if (abierto) {
        card.appendChild(construirCuerpoModulo(mod, {
          marcasAlumnoMap,
          ocultarNotas,
          estadoUI,
          onGuardarMarca,
          onMarcarModuloOGrupo,
          onMarcarBloqueLista,
          rerender: () => renderMapaMateriaPrima(container, {
            alumno, marcasAlumnoMap, ocultarNotas, estadoUI,
            onToggleOcultarNotas, onGuardarMarca, onMarcarModuloOGrupo, onMarcarBloqueLista, onCerrar
          })
        }));
      }

      grid.appendChild(card);
    }

    container.appendChild(
      el("div", { className: "mapa-categoria" },
        el("h3", { className: "mapa-categoria-titulo" }, cat.nombre),
        grid
      )
    );
  }

  // 3) Anexo de Extras (contenidos fuera del Método)
  const extras = [...marcasAlumnoMap.values()].filter((m) => m.ref.startsWith("extra-"));
  const extrasBox = el("div", { className: "extras-box" },
    el("h3", { className: "mapa-categoria-titulo" }, `Anexo · Extras fuera del Método (${extras.length})`)
  );

  const extrasList = el("div", { className: "extras-list" });
  if (extras.length === 0) {
    extrasList.appendChild(el("div", { className: "rep-meta" }, "Todavía no anotaste ejercicios extras para este alumno."));
  } else {
    for (const ex of extras) {
      const simb = SIMBOLO_ESTADO[ex.estado] || "○";
      const label = el("div", null,
        el("span", { className: `estado-pill ${ex.estado}` }, `${simb} ${ex.estado === "bien" ? "Sale bien" : "En proceso"}`),
        " ",
        el("strong", null, ex.titulo || "Extra"),
        !ocultarNotas && ex.nota ? el("span", { className: "en-proceso-nota" }, `(${ex.nota})`) : null
      );

      const btns = el("div", { className: "en-proceso-acciones" },
        ex.estado !== "bien"
          ? el("button", {
              type: "button",
              className: "btn-chico verde",
              onClick: () => onGuardarMarca(ex.ref, "bien", ex.nota, ex.titulo)
            }, "✓ Sale bien")
          : el("button", {
              type: "button",
              className: "btn-chico",
              onClick: () => onGuardarMarca(ex.ref, "proceso", ex.nota, ex.titulo)
            }, "◐ En proceso"),
        el("button", {
          type: "button",
          className: "btn-chico peligro",
          onClick: () => onGuardarMarca(ex.ref, "nada", "", ex.titulo)
        }, "Quitar")
      );

      extrasList.appendChild(el("div", { className: "extra-row" }, label, btns));
    }
  }
  extrasBox.appendChild(extrasList);

  // Formulario rápido para sumar un extra a mano
  const inpTitulo = el("input", { type: "text", placeholder: "Ej: Groove de candombe inventado en clase..." });
  const inpNota = el("input", { type: "text", placeholder: "Aclaración opcional (entre paréntesis)" });
  const selEstado = el("select", null,
    el("option", { value: "proceso" }, "En proceso"),
    el("option", { value: "bien" }, "Sale bien")
  );
  const btnAddExtra = el("button", {
    type: "button",
    className: "btn-primario",
    onClick: () => {
      const t = inpTitulo.value.trim();
      if (!t) return;
      const newRef = `extra-${generarId().slice(0, 8)}`;
      onGuardarMarca(newRef, selEstado.value, inpNota.value.trim(), t);
    }
  }, "+ Sumar extra");

  extrasBox.appendChild(
    el("div", { className: "fila-inline" }, inpTitulo, inpNota, selEstado, btnAddExtra)
  );
  container.appendChild(extrasBox);
}

function construirCuerpoModulo(mod, {
  marcasAlumnoMap,
  ocultarNotas,
  estadoUI,
  onGuardarMarca,
  onMarcarModuloOGrupo,
  onMarcarBloqueLista,
  rerender
}) {
  const body = el("div", { className: "modulo-body" });

  // Toolbar del módulo: marcar todo bien / limpiar / abrir en Método
  const urlMod = urlMetodoParaRef(refDeModulo(mod.id));
  body.appendChild(
    el("div", { className: "modulo-toolbar" },
      el("div", { className: "modulo-toolbar-btns" },
        el("button", {
          type: "button",
          className: "btn-chico verde",
          onClick: () => onMarcarModuloOGrupo({ modulo: mod.id, alcance: "modulo", estado: "bien" })
        }, "✓ Todo el módulo sale bien"),
        el("button", {
          type: "button",
          className: "btn-chico",
          onClick: () => onMarcarModuloOGrupo({ modulo: mod.id, alcance: "modulo", estado: "nada" })
        }, "Limpiar módulo")
      ),
      urlMod
        ? el("a", {
            className: "link-metodo-mini",
            href: urlMod,
            target: "_blank",
            rel: "noopener noreferrer"
          }, "↗ Abrir módulo en el Método")
        : null
    )
  );

  if (mod.tipo === "lista") {
    const renderItems = (items) => {
      const grid = el("div", { className: "tiles-grid" });
      for (const it of items) {
        if (it.baja) continue;
        const ef = obtenerEstadoEfectivo(it.ref, marcasAlumnoMap);
        const simb = SIMBOLO_ESTADO[ef.estado] || "○";
        const textoTile = it.corto || it.nombre
          ? `${it.n}. ${it.corto || it.nombre}${it.detalle ? ` (${it.detalle})` : ""}`
          : String(it.n);

        const sel = estadoUI.refEditando === it.ref;
        const btn = el("button", {
          type: "button",
          className: `tile-item ${ef.estado}${sel ? " seleccionado" : ""}`,
          title: ef.nota && !ocultarNotas ? `${etiquetaLegibleRef(it.ref)} — (${ef.nota})` : etiquetaLegibleRef(it.ref),
          onClick: () => {
            estadoUI.refEditando = sel ? null : it.ref;
            rerender();
          }
        },
          el("span", null, simb),
          el("span", null, textoTile),
          !ocultarNotas && ef.nota ? el("span", { className: "tile-nota-dot" }, "✎") : null
        );
        grid.appendChild(btn);
      }
      return grid;
    };

    if (mod.bloques && mod.bloques.length > 0) {
      for (const b of mod.bloques) {
        const subItems = mod.items.filter((i) => i.n >= b.desde && i.n <= b.hasta);
        body.appendChild(
          el("div", { className: "bloque-lista-titulo" },
            el("span", null, `${b.nombre} (${b.desde}–${b.hasta})`),
            el("button", {
              type: "button",
              className: "btn-chico verde",
              onClick: () => onMarcarBloqueLista(mod.id, b.nombre, "bien")
            }, "✓ Bloque bien")
          )
        );
        body.appendChild(renderItems(subItems));
      }
    } else {
      body.appendChild(renderItems(mod.items));
    }
  } else if (mod.tipo === "grupos") {
    const gGrid = el("div", { className: "grupos-grid" });
    for (const g of mod.grupos) {
      const gp = contarProgresoGrupo(mod, g, marcasAlumnoMap);
      const gAbierto = estadoUI.grupoAbiertoRef === g.ref;
      let gClass = "grupo-card";
      if (gAbierto) gClass += " abierto";
      if (gp.todoBien) gClass += " todo-bien";

      const gRes = gp.todoBien
        ? `✓ ${gp.total}/${gp.total}`
        : gp.bien > 0 || gp.proceso > 0
          ? `${gp.bien}/${gp.total}${gp.proceso ? ` · ${gp.proceso} proc.` : ""}`
          : `0/${gp.total}`;

      const gCard = el("div", { className: gClass },
        el("button", {
          type: "button",
          className: "grupo-header-btn",
          onClick: () => {
            estadoUI.grupoAbiertoRef = gAbierto ? null : g.ref;
            estadoUI.refEditando = null;
            rerender();
          }
        },
          el("span", null,
            el("strong", null, g.nombre),
            g.patron ? el("span", { className: "grupo-patron" }, g.patron) : null
          ),
          el("span", { className: "modulo-resumen" }, gRes)
        )
      );

      if (gAbierto) {
        const gBody = el("div", { className: "grupo-body" });
        const urlG = urlMetodoParaRef(g.ref);
        gBody.appendChild(
          el("div", { className: "modulo-toolbar" },
            el("div", { className: "modulo-toolbar-btns" },
              el("button", {
                type: "button",
                className: "btn-chico verde",
                onClick: () => onMarcarModuloOGrupo({ modulo: mod.id, alcance: "grupo", grupo: g.n, estado: "bien" })
              }, `✓ ${g.nombre} completa`),
              el("button", {
                type: "button",
                className: "btn-chico",
                onClick: () => onMarcarModuloOGrupo({ modulo: mod.id, alcance: "grupo", grupo: g.n, estado: "nada" })
              }, "Limpiar")
            ),
            urlG
              ? el("a", {
                  className: "link-metodo-mini",
                  href: urlG,
                  target: "_blank",
                  rel: "noopener noreferrer"
                }, "↗ Ver en el Método")
              : null
          )
        );

        const tGrid = el("div", { className: "tiles-grid" });
        for (const it of g.items) {
          const ef = obtenerEstadoEfectivo(it.ref, marcasAlumnoMap);
          const simb = SIMBOLO_ESTADO[ef.estado] || "○";
          const sel = estadoUI.refEditando === it.ref;
          tGrid.appendChild(
            el("button", {
              type: "button",
              className: `tile-item ${ef.estado}${sel ? " seleccionado" : ""}`,
              onClick: () => {
                estadoUI.refEditando = sel ? null : it.ref;
                rerender();
              }
            },
              el("span", null, simb),
              el("span", null, `Ritmo ${it.n}`),
              !ocultarNotas && ef.nota ? el("span", { className: "tile-nota-dot" }, "✎") : null
            )
          );
        }
        gBody.appendChild(tGrid);
        gCard.appendChild(gBody);
      }

      gGrid.appendChild(gCard);
    }
    body.appendChild(gGrid);
  }

  // Editor inline del casillero tocado
  if (estadoUI.refEditando) {
    const refSel = estadoUI.refEditando;
    const ef = obtenerEstadoEfectivo(refSel, marcasAlumnoMap);
    let estadoElegido = ef.estado;
    const urlItem = urlMetodoParaRef(refSel);

    const inpNota = el("input", {
      type: "text",
      value: ef.nota || "",
      placeholder: "Aclaración fija entre paréntesis (ej: le cuesta el bombo, casi lo tiene)..."
    });

    const btnNada = el("button", { type: "button", className: `btn-estado-opt${estadoElegido === "nada" ? " activo-nada" : ""}` }, "○ Sin ver");
    const btnProc = el("button", { type: "button", className: `btn-estado-opt${estadoElegido === "proceso" ? " activo-proceso" : ""}` }, "◐ En proceso");
    const btnBien = el("button", { type: "button", className: `btn-estado-opt${estadoElegido === "bien" ? " activo-bien" : ""}` }, "✓ Sale bien");

    const refrescarBtns = () => {
      btnNada.className = `btn-estado-opt${estadoElegido === "nada" ? " activo-nada" : ""}`;
      btnProc.className = `btn-estado-opt${estadoElegido === "proceso" ? " activo-proceso" : ""}`;
      btnBien.className = `btn-estado-opt${estadoElegido === "bien" ? " activo-bien" : ""}`;
    };
    btnNada.onclick = () => { estadoElegido = "nada"; refrescarBtns(); };
    btnProc.onclick = () => { estadoElegido = "proceso"; refrescarBtns(); };
    btnBien.onclick = () => { estadoElegido = "bien"; refrescarBtns(); };

    const editor = el("div", { className: "tile-editor" },
      el("div", { className: "tile-editor-top" },
        el("span", { className: "tile-editor-titulo" }, etiquetaLegibleRef(refSel)),
        urlItem
          ? el("a", {
              className: "link-metodo-mini",
              href: urlItem,
              target: "_blank",
              rel: "noopener noreferrer"
            }, "↗ Ver en el Método")
          : null
      ),
      el("div", { className: "tile-editor-estados" }, btnNada, btnProc, btnBien),
      el("div", { className: "tile-editor-nota-row" },
        inpNota,
        el("button", {
          type: "button",
          className: "btn-primario",
          onClick: () => {
            onGuardarMarca(refSel, estadoElegido, inpNota.value.trim(), null);
            estadoUI.refEditando = null;
          }
        }, "Guardar")
      )
    );
    body.appendChild(editor);
  }

  return body;
}
