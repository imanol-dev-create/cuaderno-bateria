// Pantalla "Datos" de un alumno: lo que falta está en amarillo, con la pregunta para hacerle.
// Se escribe encima y se guarda solo. Con Enter pasa a la siguiente pregunta que falta.

import { microfonoPara } from "./dictado.js";
import {
  cambiarDeDia, completarDatos, DATOS, datosQueFaltan, identificarCancion, limpiarInstrumentos, ponerBateria, ponerCumpleanos, ponerEdad, textoEdad
} from "./ficha.js";
import { leerDatos } from "./ia.js";
import { leerLS, LS_KEYS } from "./storage.js";
import { selectorDeDia } from "./ui-alumnos.js";
import { cabezaGrande } from "./ui-ficha.js";
import { boton, clonar, el, enumerar, formatearFecha, generarId, leerCumpleanos, normalizarFecha, normalizarTexto } from "./utils.js";

export function vistaDatos(app) {
  const a = app.alumno();
  const faltan = datosQueFaltan(a);
  const falta = (d) => faltan.includes(d);

  const tarjeta = (nombre, enAmarillo, ...control) => el("section", { className: `dato ${enAmarillo ? "dato--falta" : ""}` }, el("h2", null, nombre), ...control);

  // Cómo se muestra y cómo se guarda cada uno; el resto es texto tal cual. `duda` dice qué contestar si no se entiende: nunca se guarda algo que después no sirve
  const especiales = {
    primeraClase: { mostrar: formatearFecha(a.datos.primeraClase, true), guardar: (x, v) => (x.datos.primeraClase = normalizarFecha(v)) },
    edad: { mostrar: textoEdad(a.datos), duda: (v) => !/\d/.test(v) && "Escribí la edad con números, por ejemplo: 13", guardar: (x, v) => ponerEdad(x.datos, v) },
    cumpleanos: { mostrar: a.datos.cumpleanos, duda: (v) => !leerCumpleanos(v) && "No entendí esa fecha. Escribila así: 24/12/2011", guardar: (x, v) => ponerCumpleanos(x.datos, v) },
    otrosInstrumentos: { mostrar: a.datos.otrosInstrumentos, guardar: (x, v) => (x.datos.otrosInstrumentos = limpiarInstrumentos(v)) }
  };
  const campoDeTexto = (d) => {
    const { mostrar, guardar, duda } = especiales[d.id] || { mostrar: a.datos[d.id], guardar: (x, v) => (x.datos[d.id] = v.trim()) };
    return tarjeta(d.nombre, falta(d), el("input", {
      type: "text", className: `dato__campo ${mostrar.length > 16 ? "dato__campo--largo" : ""}`, "aria-label": d.nombre, "data-foco": d.id, placeholder: d.pregunta, value: mostrar, autocomplete: "off",
      onKeydown: irALaSiguiente,
      onChange: (ev) => {
        const problema = ev.target.value.trim() && duda?.(ev.target.value);
        if (problema) {
          app.avisar(problema);
          setTimeout(() => ev.target.focus()); // Vuelve al casillero, con lo escrito, para corregirlo
          return;
        }
        app.editarAlumno(a.id, (x) => guardar(x, ev.target.value), "Guardado");
      }
    }));
  };

  const campoBateria = (d) => {
    const { bateria, bateriaTipo, bateriaDetalle } = a.datos;
    const alternarTipo = (tipo) => app.editarAlumno(a.id, ({ datos }) => {
      const tipos = ["acústica", "electrónica"].filter((t) => datos.bateriaTipo.includes(t) !== (t === tipo));
      datos.bateria = tipos.length > 0 ? "si" : "";
      datos.bateriaTipo = tipos.join(" y ");
    }, "Guardado");
    const opcion = (texto, activa, alTocar) => boton("opcion", texto, alTocar, { "aria-pressed": String(activa) });
    const pregunta = () => el("span", { className: "dato__pregunta" }, bateria === "si" ? "Tiene. ¿De qué tipo?" : d.pregunta);
    const detalle = () => el("input", {
      type: "text", className: "dato__campo dato__campo--chico", "aria-label": "Detalle de la batería", "data-foco": "bateriaDetalle",
      placeholder: "Marca o detalle", value: bateriaDetalle, autocomplete: "off", onKeydown: irALaSiguiente,
      onChange: (ev) => app.editarAlumno(a.id, (x) => (x.datos.bateriaDetalle = ev.target.value.trim()), "Guardado")
    });
    const ficha = tarjeta(d.nombre, falta(d), el("div", { className: "dato__opciones" },
      opcion("No", bateria === "no", () => app.editarAlumno(a.id, (x) => ponerBateria(x.datos, bateria === "no" ? "" : "no"), "Guardado")),
      opcion("Acústica", bateriaTipo.includes("acústica"), () => alternarTipo("acústica")),
      opcion("Electrónica", bateriaTipo.includes("electrónica"), () => alternarTipo("electrónica")),
      falta(d) ? pregunta() : detalle()));
    ficha.classList.add("dato--doble");
    return ficha;
  };

  const nombre = tarjeta("Nombre", false, el("input", {
    type: "text", className: "dato__campo", "aria-label": "Nombre", "data-foco": "nombre", value: a.nombre,
    onChange: (ev) => {
      const nuevo = ev.target.value.trim();
      const repetido = app.estado.alumnos.some((x) => x.id !== a.id && normalizarTexto(x.nombre) === normalizarTexto(nuevo));
      if (!nuevo || repetido) {
        ev.target.value = a.nombre;
        app.avisar(repetido ? `Ya hay otro alumno que se llama ${nuevo}.` : "El nombre no puede quedar vacío.");
      } else {
        app.editarAlumno(a.id, (x) => (x.nombre = nuevo), "Guardado");
      }
    }
  }));

  const dia = tarjeta("Día", false, selectorDeDia(a.dia, {
    className: "dato__campo", "aria-label": "Día", "data-foco": "dia",
    onChange: (ev) => app.editarAlumno(a.id, (x) => cambiarDeDia(x, ev.target.value, app.estado.alumnos), "Guardado")
  }));

  return el("div", { className: "grande" },
    cabezaGrande(app, a, "Datos"),
    faltan.length > 0 && todoJunto(app, a),
    el("div", { className: "datos" },
      nombre, dia, DATOS.map((d) => (d.id === "bateria" ? campoBateria(d) : campoDeTexto(d)))),
    el("div", { className: "datos-listas" },
      lista({
        app, a, campo: "pedidos", clave: "titulo", titulo: "Canciones que pidió", className: "bloque bloque--repertorio datos-lista", ejemplo: "Sumar una canción",
        crear: (texto) => ({ id: generarId(), ...identificarCancion(texto, "", app.estado.alumnos) })
      }),
      lista({
        app, a, campo: "notas", clave: "texto", titulo: "Para tener en cuenta", className: "datos-lista datos-lista--notas", ejemplo: "Sumar algo",
        crear: (texto) => ({ id: generarId(), texto })
      })),
    el("div", { className: "datos-pie" },
      boton("boton", a.archivado ? "Sacar del archivo" : "Archivar alumno", () =>
        app.editarAlumno(a.id, (x) => (x.archivado = !x.archivado), a.archivado ? `${a.nombre} vuelve a la lista` : `${a.nombre} quedó en Archivados`)),
      boton("boton boton--peligro", "Eliminar alumno", () => app.confirmar(
        `¿Eliminar a ${a.nombre}?`, "Se borra su ficha completa. Si solo dejó de venir, conviene archivarlo: no aparece en la semana, pero no se pierde nada.",
        "Eliminar", () => eliminar(app, a)))));
}

/** Contar todo de una, hablando o escribiendo, y que se llenen los casilleros. */
function todoJunto(app, a) {
  const campo = el("input", {
    type: "text", className: "campo", placeholder: "Contá todo junto: tiene 12 años, cumple el 14 de marzo, batería electrónica...", "aria-label": "Contar los datos todos juntos",
    "data-foco": "todo-junto", autocomplete: "off"
  });
  const micro = microfonoPara(campo, (mensaje) => app.avisar(mensaje));
  const enviar = el("button", { type: "submit", className: "boton boton--fuerte" }, "Completar");
  return el("form", {
    className: "todo-junto",
    onSubmit: async (ev) => {
      ev.preventDefault();
      await micro.terminar();
      const dicho = campo.value.trim();
      if (!dicho || enviar.disabled) return;
      enviar.disabled = true;
      enviar.textContent = "Un segundo...";
      const res = await leerDatos({ apiKey: leerLS(LS_KEYS.API_KEY), dicho });
      enviar.disabled = false;
      enviar.textContent = "Completar";
      if (res.faltaClave) app.abrirAjustes(res.error);
      else if (!res.ok) app.avisar(res.error);
      if (!res.ok) return;
      const listo = completarDatos(clonar(app.alumno(a.id)), res.datos, app.estado.alumnos);
      if (listo.length === 0) {
        app.avisar("No encontré ningún dato en eso.");
        return;
      }
      campo.value = "";
      app.editarAlumno(a.id, (x) => completarDatos(x, res.datos, app.estado.alumnos), `Completé: ${enumerar(listo)}`);
    }
  }, campo, micro.boton, enviar);
}

function irALaSiguiente(ev) {
  if (ev.key !== "Enter") return;
  ev.preventDefault();
  const preguntas = [...document.querySelectorAll(".datos .dato--falta input")].filter((n) => n !== ev.target);
  const siguiente = preguntas.find((n) => ev.target.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING);
  // Al salir del campo se guarda solo
  if (siguiente) siguiente.focus();
  else ev.target.blur();
}

function lista({ app, a, campo, clave, titulo, className, ejemplo, crear }) {
  return el("section", { className },
    el("h2", null, titulo),
    a[campo].map((x) => el("div", { className: "renglon" },
      el("input", {
        type: "text", "aria-label": titulo, "data-foco": x.id, value: x[clave],
        onChange: (ev) => {
          const texto = ev.target.value.trim();
          app.editarAlumno(a.id, (al) => {
            if (texto) al[campo].find((y) => y.id === x.id)[clave] = texto;
            else al[campo] = al[campo].filter((y) => y.id !== x.id);
          }, "Guardado");
        }
      }),
      boton("renglon__quitar", "Quitar", () => app.editarAlumno(a.id, (al) => (al[campo] = al[campo].filter((y) => y.id !== x.id)), `Quitaste «${x[clave]}»`)))),
    el("form", {
      className: "renglon renglon--nuevo",
      onSubmit: (ev) => {
        ev.preventDefault();
        const entrada = ev.target.elements[0];
        const texto = entrada.value.trim();
        if (!texto) return;
        entrada.value = "";
        app.editarAlumno(a.id, (al) => al[campo].push(crear(texto)), "Guardado");
      }
    },
      el("input", { type: "text", placeholder: ejemplo, "aria-label": ejemplo, "data-foco": `nuevo-${campo}`, autocomplete: "off" }),
      el("button", { type: "submit", className: "renglon__quitar" }, "Sumar")));
}

async function eliminar(app, a) {
  const ok = await app.cambiar((estado) => [
    { store: "alumnos", op: "delete", key: a.id },
    ...estado.marcas.filter((m) => m.alumnoId === a.id).map((m) => ({ store: "marcas", op: "delete", key: m.key }))
  ], `Eliminaste a ${a.nombre}`);
  if (ok) app.ir();
}
