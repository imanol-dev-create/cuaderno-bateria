// Casillero de fecha: solo números, con las barritas puestas. Al completar el día salta al mes, y del mes al año.

import { anioEntero, el, leerCumpleanos, normalizarFecha, partirFecha } from "./utils.js";

const PARTES = {
  dia: { nombre: "día", muestra: "dd", largo: 2, max: 31 },
  mes: { nombre: "mes", muestra: "mm", largo: 2, max: 12 },
  anio: { nombre: "año", muestra: "aaaa", largo: 4, max: 9999 }
};

const escribir = (id, n) => (n ? String(n).padStart(PARTES[id].largo, "0") : "");

/**
 * partes: ["dia", "mes", "anio"] o ["mes", "anio"]. hacenFalta: las que no pueden quedar vacías.
 * valor: { dia, mes, anio } con lo que haya. alCambiar recibe lo mismo, o null si se borró todo.
 * revisar(valor) puede devolver qué tiene de malo. alError(texto) lo muestra.
 */
export function campoDeFecha({ nombre, foco, partes = ["dia", "mes", "anio"], hacenFalta, valor = {}, revisar = () => "", alCambiar, alError, alSeguir = () => {} }) {
  const campos = {};
  const lista = partes.map((id) => (campos[id] = el("input", {
    type: "text", inputmode: "numeric", className: `fecha__parte fecha__parte--${id}`, value: escribir(id, valor?.[id]), placeholder: PARTES[id].muestra,
    "aria-label": `${nombre}, ${PARTES[id].nombre}`, "data-foco": `${foco}-${id}`, autocomplete: "off",
    onFocus: (ev) => ev.target.select(),
    onInput: () => alEscribir(id),
    onKeydown: (ev) => alTocarTecla(ev, id),
    onPaste: pegar
  })));
  const ir = (id, pasos) => lista[partes.indexOf(id) + pasos]?.focus();
  const leer = () => Object.fromEntries(partes.map((id) => [id, Number(campos[id].value) || null]));
  let guardado = JSON.stringify(leer());

  function alEscribir(id) {
    const campo = campos[id];
    const { largo, max, nombre: parte } = PARTES[id];
    const paso = /[/.\-\s]$/.test(campo.value); // Tocó la barra: quiere pasar a la siguiente
    let v = campo.value.replace(/\D/g, "").slice(0, largo);
    // Un 4 en el día, o un 2 en el mes, ya no pueden ser el principio de otro número
    if (id !== "anio" && v.length === 1 && v !== "0" && (paso || Number(v) * 10 > max)) v = `0${v}`;
    if (v.length === 2 && id !== "anio" && (Number(v) < 1 || Number(v) > max)) {
      campo.value = "";
      alError(`El ${parte} va del 1 al ${max}.`);
      return;
    }
    campo.value = v;
    if (id === "anio") {
      if (v.length === largo) confirmar();
    } else if (v.length === largo || (paso && id === partes[0])) ir(id, 1); // En las otras, una barra sola es la que ya se saltó
  }

  function alTocarTecla(ev, id) {
    const { value, selectionStart: desde, selectionEnd: hasta } = ev.target;
    if (ev.key === "Enter") {
      ev.preventDefault();
      if (confirmar(true)) alSeguir(ev);
    } else if ((ev.key === "Backspace" && !value) || (ev.key === "ArrowLeft" && hasta === 0)) {
      ev.preventDefault();
      ir(id, -1);
    } else if (ev.key === "ArrowRight" && desde === value.length) {
      ev.preventDefault();
      ir(id, 1);
    }
  }

  function pegar(ev) {
    const texto = ev.clipboardData.getData("text");
    const fecha = leerCumpleanos(texto) || partirFecha(normalizarFecha(texto, true));
    if (!fecha) return;
    ev.preventDefault();
    for (const id of partes) campos[id].value = escribir(id, fecha[id]);
    confirmar(true);
  }

  /** Guarda si está completa. alSalir: ya no va a escribir más, así que si le falta algo hay que decirlo. */
  function confirmar(alSalir = false) {
    if (alSalir && campos.anio.value.length === 2) campos.anio.value = anioEntero(campos.anio.value);
    const v = leer();
    if (JSON.stringify(v) === guardado) return true;
    const vacia = partes.every((id) => !v[id]);
    const falta = hacenFalta.filter((id) => !v[id]);
    if (!vacia && falta.length > 0) {
      if (alSalir) alError(`A la fecha le falta el ${PARTES[falta[0]].nombre}.`);
      return false;
    }
    const problema = !vacia && (revisarPartes(v) || revisar(v));
    if (problema) {
      alError(problema);
      return false;
    }
    guardado = JSON.stringify(v);
    alCambiar(vacia ? null : v);
    return true;
  }

  const grupo = el("div", {
    className: "fecha", role: "group", "aria-label": nombre,
    onFocusout: (ev) => grupo.isConnected && !grupo.contains(ev.relatedTarget) && confirmar(true)
  }, lista.map((campo, i) => [i > 0 && el("span", { "aria-hidden": "true" }, "/"), campo]));
  return grupo;
}

function revisarPartes({ dia, mes, anio }) {
  if (anio && (anio < 1900 || anio > new Date().getFullYear() + 1)) return "Revisá el año.";
  if (dia && !mes) return "A la fecha le falta el mes.";
  if (dia && new Date(anio || 2024, mes - 1, dia).getMonth() !== mes - 1) return "Ese día no existe en ese mes.";
  return "";
}
