// Pantalla "Datos" de un alumno: se escribe encima y se guarda solo.

import { DATOS, identificarCancion } from "./ficha.js";
import { selectorDeDia } from "./ui-alumnos.js";
import { cabezaGrande } from "./ui-ficha.js";
import { boton, el, formatearFecha, generarId, normalizarFecha, normalizarTexto } from "./utils.js";

export function vistaDatos(app) {
  const a = app.alumno();
  const guardarDato = (campo, valor) => app.editarAlumno(a.id, (x) => (x.datos[campo] = valor), "Guardado");

  const tarjeta = (nombre, falta, ...control) => el("section", { className: `dato ${falta ? "dato--falta" : ""}` }, el("h2", null, nombre), ...control);
  const campoDeTexto = (d) => {
    const esFecha = d.id === "primeraClase";
    const valor = a.datos[d.id];
    return tarjeta(d.nombre, !valor, el("input", {
      type: "text", className: "dato__campo", "aria-label": d.nombre, "data-foco": d.id, placeholder: `Falta (ej: ${d.ejemplo})`,
      value: esFecha ? formatearFecha(valor, true) : valor,
      onChange: (ev) => guardarDato(d.id, esFecha ? normalizarFecha(ev.target.value) : ev.target.value.trim())
    }));
  };

  const bateria = tarjeta("Batería en casa", !a.datos.bateria,
    el("div", { className: "dato__opciones" }, [["si", "Sí"], ["no", "No"]].map(([id, texto]) =>
      boton("opcion", texto, () => guardarDato("bateria", a.datos.bateria === id ? "" : id), { "aria-pressed": String(a.datos.bateria === id) })),
    el("input", {
      type: "text", className: "dato__campo dato__campo--chico", "aria-label": "Detalle de la batería", "data-foco": "bateriaDetalle",
      placeholder: "Detalle", value: a.datos.bateriaDetalle,
      onChange: (ev) => guardarDato("bateriaDetalle", ev.target.value.trim())
    })));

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
    onChange: (ev) => app.anotar(a.id, [{ tipo: "moverAlumno", dia: ev.target.value }], "Guardado")
  }));

  const [primeraClase, duracion, , cumpleanos, nivelInicial] = DATOS;

  return el("div", { className: "grande" },
    cabezaGrande(app, a, "Datos"),
    el("div", { className: "datos" },
      nombre, dia, campoDeTexto(primeraClase), campoDeTexto(duracion), bateria, campoDeTexto(cumpleanos), campoDeTexto(nivelInicial)),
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
