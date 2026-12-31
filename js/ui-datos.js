// Pantalla "Datos" de un alumno: lo que falta está en amarillo, con la pregunta para hacerle.
// Donde hay pocas respuestas posibles van botones, y en las fechas solo entran números. Se guarda solo; con Enter pasa a lo próximo que falta.

import { microfonoPara } from "./dictado.js";
import {
  cambiarDeDia, completarDatos, DATOS, datosQueFaltan, edadDe, limpiarInstrumentos, OPCIONES, ponerBateria, ponerCumpleanos, ponerEdad, separarPedidos
} from "./ficha.js";
import { leerDatos } from "./ia.js";
import { leerLS, LS_KEYS } from "./storage.js";
import { selectorDeDia } from "./ui-alumnos.js";
import { campoDeFecha } from "./ui-fecha.js";
import { cabezaGrande } from "./ui-ficha.js";
import { boton, clonar, el, enumerar, escribirCumpleanos, escribirFecha, generarId, hoyLocal, leerCumpleanos, normalizarTexto, partirFecha } from "./utils.js";

export function vistaDatos(app) {
  const a = app.alumno();
  const faltan = datosQueFaltan(a);
  const falta = (d) => faltan.includes(d);

  const guardar = (cambio) => app.editarAlumno(a.id, (x) => cambio(x.datos), "Guardado");
  const avisar = (texto) => app.avisar(texto);

  const tarjeta = (nombre, enAmarillo, ...control) => el("section", { className: `dato ${enAmarillo ? "dato--falta" : ""}` }, el("h2", null, nombre), ...control);
  /** La de los datos que no son texto: si falta, la pregunta va al lado del nombre. */
  const pregunta = (d, texto = d.pregunta) => falta(d) && el("span", { className: "dato__pregunta" }, texto);
  const doble = (ficha) => {
    ficha.classList.add("dato--doble");
    return ficha;
  };

  const casilleros = {
    primeraClase: (d) => tarjeta([d.nombre, pregunta(d)], falta(d), campoDeFecha({
      nombre: d.nombre, foco: d.id, valor: partirFecha(a.datos.primeraClase), hacenFalta: ["anio"], alError: avisar, alSeguir: irALaSiguiente,
      alCambiar: (v) => guardar((datos) => (datos.primeraClase = v ? escribirFecha(v) : ""))
    })),
    cumpleanos: (d) => tarjeta([d.nombre, pregunta(d)], falta(d), campoDeFecha({
      nombre: d.nombre, foco: d.id, valor: leerCumpleanos(a.datos.cumpleanos), hacenFalta: ["dia", "mes"], alError: avisar, alSeguir: irALaSiguiente,
      revisar: (v) => (v.anio && escribirFecha(v) > hoyLocal() ? "Ese cumpleaños todavía no llegó. Revisá el año." : ""),
      alCambiar: (v) => guardar((datos) => ponerCumpleanos(datos, v ? escribirCumpleanos(v) : ""))
    })),
    edad: (d) => tarjeta([d.nombre, pregunta(d)], falta(d), el("div", { className: "fecha" },
      el("input", {
        type: "text", inputmode: "numeric", className: "fecha__parte", "aria-label": d.nombre, "data-foco": d.id, value: edadDe(a.datos) ?? "", autocomplete: "off",
        onFocus: (ev) => ev.target.select(),
        onInput: (ev) => (ev.target.value = ev.target.value.replace(/\D/g, "").slice(0, 2)),
        onKeydown: (ev) => ev.key === "Enter" && irALaSiguiente(ev),
        onChange: (ev) => guardar((datos) => ponerEdad(datos, ev.target.value))
      }), "años")),
    duracion: (d) => tarjeta([d.nombre, pregunta(d)], falta(d), botones(d)),
    nivelInicial: (d) => doble(tarjeta([d.nombre, pregunta(d)], falta(d), botones(d))),
    bateria: (d) => doble(tarjeta([d.nombre, pregunta(d, a.datos.bateria === "si" ? "Tiene. ¿De qué tipo?" : d.pregunta)], falta(d), bateria(d))),
    otrosInstrumentos: (d) => doble(tarjeta(d.nombre, falta(d), el("input", {
      type: "text", className: "dato__campo", "aria-label": d.nombre, "data-foco": d.id, placeholder: d.pregunta, value: a.datos.otrosInstrumentos, autocomplete: "off",
      onKeydown: (ev) => ev.key === "Enter" && irALaSiguiente(ev),
      onChange: (ev) => guardar((datos) => (datos.otrosInstrumentos = limpiarInstrumentos(ev.target.value)))
    })))
  };

  const opcion = (id, texto, activa, alTocar) => boton("opcion", texto, alTocar, { "aria-pressed": String(activa), "data-foco": `${id}-${texto}` });

  /** Una sola opción. Tocar la elegida la saca. */
  function botones({ id }) {
    return el("div", { className: "dato__opciones" }, OPCIONES[id].map((texto) => {
      const activa = a.datos[id] === texto;
      return opcion(id, texto, activa, () => guardar((datos) => (datos[id] = activa ? "" : texto)));
    }));
  }

  function bateria(d) {
    const { bateria: tiene, bateriaTipo, bateriaDetalle } = a.datos;
    const alternarTipo = (tipo) => guardar((datos) => {
      const tipos = ["acústica", "electrónica"].filter((t) => datos.bateriaTipo.includes(t) !== (t === tipo));
      datos.bateria = tipos.length > 0 ? "si" : "";
      datos.bateriaTipo = tipos.join(" y ");
    });
    return el("div", { className: "dato__opciones" },
      opcion(d.id, "No", tiene === "no", () => guardar((datos) => ponerBateria(datos, tiene === "no" ? "" : "no"))),
      opcion(d.id, "Acústica", bateriaTipo.includes("acústica"), () => alternarTipo("acústica")),
      opcion(d.id, "Electrónica", bateriaTipo.includes("electrónica"), () => alternarTipo("electrónica")),
      tiene === "si" && !falta(d) && el("input", {
        type: "text", className: "dato__campo dato__campo--chico", "aria-label": "Detalle de la batería", "data-foco": "bateriaDetalle",
        placeholder: "Marca o detalle", value: bateriaDetalle, autocomplete: "off", onKeydown: (ev) => ev.key === "Enter" && irALaSiguiente(ev),
        onChange: (ev) => guardar((datos) => (datos.bateriaDetalle = ev.target.value.trim()))
      }));
  }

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
      nombre, dia, DATOS.map((d) => casilleros[d.id](d))),
    el("div", { className: "datos-listas" },
      lista({
        app, a, campo: "pedidos", clave: "titulo", titulo: "Canciones que pidió", className: "bloque bloque--repertorio datos-lista", ejemplo: "Sumar una canción, o varias con comas",
        crear: (texto) => separarPedidos(texto, app.estado.alumnos)
      }),
      lista({
        app, a, campo: "notas", clave: "texto", titulo: "Para tener en cuenta", className: "datos-lista datos-lista--notas", ejemplo: "Sumar algo",
        crear: (texto) => [{ id: generarId(), texto }]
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
    className: "todo-junto", "data-queda": "todo-junto",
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

/** Con Enter pasa al próximo casillero amarillo, sea para escribir o para elegir. Al salir del campo se guarda solo. */
function irALaSiguiente(ev) {
  ev.preventDefault();
  const actual = ev.target.closest(".dato");
  const siguiente = [...document.querySelectorAll(".datos .dato--falta")].find((n) => n !== actual && actual.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING);
  if (siguiente) siguiente.querySelector("input, button").focus();
  else ev.target.blur();
}

/** `crear` devuelve lo que sale de un texto: puede ser más de uno. */
function lista({ app, a, campo, clave, titulo, className, ejemplo, crear }) {
  return el("section", { className },
    el("h2", null, titulo),
    a[campo].map((x) => el("div", { className: "renglon" },
      el("input", {
        type: "text", "aria-label": titulo, "data-foco": x.id, value: x[clave],
        onChange: (ev) => {
          const texto = ev.target.value.trim();
          const nuevos = texto ? crear(texto) : [];
          app.editarAlumno(a.id, (al) => {
            if (texto && nuevos.length < 2) al[campo].find((y) => y.id === x.id)[clave] = texto;
            else al[campo] = al[campo].flatMap((y) => (y.id === x.id ? nuevos : [y]));
          }, "Guardado");
        }
      }),
      boton("renglon__quitar", "Quitar", () => app.editarAlumno(a.id, (al) => (al[campo] = al[campo].filter((y) => y.id !== x.id)), `Quitaste «${x[clave]}»`)))),
    el("form", {
      className: "renglon renglon--nuevo", "data-queda": `nuevo-${campo}`,
      onSubmit: (ev) => {
        ev.preventDefault();
        const entrada = ev.target.elements[0];
        const texto = entrada.value.trim();
        if (!texto) return;
        entrada.value = "";
        const nuevos = crear(texto);
        app.editarAlumno(a.id, (al) => al[campo].push(...nuevos), nuevos.length > 1 ? `Sumaste ${nuevos.length}` : "Guardado");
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
