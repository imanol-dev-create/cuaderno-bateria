// Dictado continuo por voz en Chrome y Edge (Web Speech API) sin duplicados.
// Algoritmo auditado: separa texto confirmado y provisorio, lee siempre desde event.resultIndex,
// re-engancha tras 250ms si no se tocó Stop, tiene guardia anti-bucle y reintento progresivo en red.

import { el } from "./utils.js";

export class ControladorDictado {
  constructor({ onTexto, onEstado, onError }) {
    this.onTexto = onTexto || (() => {});
    this.onEstado = onEstado || (() => {});
    this.onError = onError || (() => {});

    this.SpeechRecognition =
      typeof window !== "undefined"
        ? window.SpeechRecognition || window.webkitSpeechRecognition || null
        : null;

    this.recognition = null;
    this.grabando = false;
    this.detenidoPorUsuario = true;
    this.confirmado = "";
    this.provisorio = "";
    this.tiemposReinicio = [];
    this.reintentosRed = 0;
    this.timerReinicio = null;
    this.esperandoRed = false;
    this.alCerrar = null;
  }

  esCompatible() {
    return Boolean(this.SpeechRecognition);
  }

  iniciar(textoActualEnBarra = "") {
    if (!this.esCompatible()) {
      this.onError("Este navegador no soporta dictado por voz. Usá Chrome o Edge en la notebook.");
      return false;
    }
    if (this.grabando) return true;

    this.confirmado = String(textoActualEnBarra || "").trim();
    this.provisorio = "";
    this.detenidoPorUsuario = false;
    this.tiemposReinicio = [];
    this.reintentosRed = 0;
    this.grabando = true;
    this.onEstado("grabando");

    this._arrancarSesion();
    return true;
  }

  detener() {
    this.detenidoPorUsuario = true;
    clearTimeout(this.timerReinicio);
    this.timerReinicio = null;
    this.esperandoRed = false;

    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        this._consolidarYCerrar();
      }
    } else {
      this._consolidarYCerrar();
    }
  }

  /**
   * Frena y espera el texto final, que el navegador entrega un instante después de frenar.
   */
  detenerYEsperar(maxMs = 1500) {
    if (!this.grabando) return Promise.resolve();
    return new Promise((resolve) => {
      const tope = setTimeout(() => this._consolidarYCerrar(), maxMs);
      this.alCerrar = () => {
        clearTimeout(tope);
        resolve();
      };
      this.detener();
    });
  }

  _arrancarSesion() {
    if (this.detenidoPorUsuario) return;

    // Guardia anti-bucle: más de 5 reinicios en 10 segundos detienen la grabación
    const ahora = Date.now();
    this.tiemposReinicio = this.tiemposReinicio.filter((t) => ahora - t < 10000);
    if (this.tiemposReinicio.length >= 5) {
      this.detenidoPorUsuario = true;
      this.grabando = false;
      this.onEstado("error");
      this.onError("El micrófono se reinició demasiadas veces seguidas. Revisá el permiso o el micrófono.");
      return;
    }
    this.tiemposReinicio.push(ahora);

    const rec = new this.SpeechRecognition();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "es-AR";
    this.recognition = rec;

    rec.onresult = (event) => {
      this.reintentosRed = 0;
      let nuevoProvisorio = "";
      // NUNCA releer desde 0: siempre desde event.resultIndex
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const texto = (res[0]?.transcript || "").trim();
        if (!texto) continue;
        if (res.isFinal) {
          this.confirmado = this._unirFragmento(this.confirmado, texto);
        } else {
          nuevoProvisorio = this._unirFragmento(nuevoProvisorio, texto);
        }
      }
      this.provisorio = nuevoProvisorio;
      this.onTexto(this._unirFragmento(this.confirmado, this.provisorio));
    };

    rec.onerror = (event) => {
      const err = event.error;
      if (err === "no-speech" || err === "aborted") {
        // Reinicia solo en onend si no se tocó Stop
        return;
      }
      if (err === "network") {
        const esperas = [1000, 2000, 4000];
        if (this.reintentosRed < esperas.length && !this.detenidoPorUsuario) {
          const espera = esperas[this.reintentosRed++];
          clearTimeout(this.timerReinicio);
          this.esperandoRed = true;
          this.timerReinicio = setTimeout(() => {
            this.esperandoRed = false;
            this._arrancarSesion();
          }, espera);
          return;
        }
        this.detenidoPorUsuario = true;
        this.grabando = false;
        this.onEstado("error");
        this.onError("Se perdió la conexión con el reconocimiento de voz. Tu texto quedó guardado en la barra.");
        return;
      }
      if (err === "not-allowed" || err === "service-not-allowed") {
        this.detenidoPorUsuario = true;
        this.grabando = false;
        this.onEstado("error");
        this.onError("Permiso de micrófono bloqueado. Tocá el ícono de candado/ajustes a la izquierda de la dirección y habilitá el micrófono.");
        return;
      }
      if (err === "audio-capture") {
        this.detenidoPorUsuario = true;
        this.grabando = false;
        this.onEstado("error");
        this.onError("No se detectó un micrófono disponible (o lo está usando otra aplicación).");
      }
    };

    rec.onend = () => {
      if (this.provisorio) {
        this.confirmado = this._unirFragmento(this.confirmado, this.provisorio);
        this.provisorio = "";
        this.onTexto(this.confirmado);
      }

      if (this.detenidoPorUsuario) {
        this._consolidarYCerrar();
        return;
      }

      // Re-enganche automático tras 250ms si sigue grabando. Esta sesión ya terminó: si se toca
      // Frenar en el medio, no hay nada que frenar y se cierra en el momento
      this.recognition = null;
      if (this.esperandoRed) return; // Ya hay un reintento programado, con su propia espera
      clearTimeout(this.timerReinicio);
      this.timerReinicio = setTimeout(() => {
        if (!this.detenidoPorUsuario) this._arrancarSesion();
      }, 250);
    };

    try {
      rec.start();
    } catch {
      this.detenidoPorUsuario = true;
      this.grabando = false;
      this.onEstado("error");
      this.onError("No se pudo iniciar el micrófono.");
    }
  }

  _consolidarYCerrar() {
    if (this.provisorio) {
      this.confirmado = this._unirFragmento(this.confirmado, this.provisorio);
      this.provisorio = "";
      this.onTexto(this.confirmado);
    }
    if (this.recognition) this.recognition.onresult = this.recognition.onend = null;
    this.recognition = null;
    this.grabando = false;
    this.onEstado("inactivo");
    if (this.alCerrar) this.alCerrar();
    this.alCerrar = null;
  }

  _unirFragmento(base, extra) {
    if (!base) return extra;
    if (!extra) return base;
    return `${base} ${extra}`;
  }
}

/**
 * Botón de micrófono para un campo de texto. `terminar()` frena y espera las últimas palabras.
 */
export function microfonoPara(campo, alError) {
  const palabra = el("span", null, "Dictar");
  const dictado = new ControladorDictado({
    onTexto: (texto) => {
      campo.value = texto;
      campo.dispatchEvent(new Event("input"));
    },
    onEstado: () => {
      boton.classList.toggle("microfono--grabando", dictado.grabando);
      palabra.textContent = dictado.grabando ? "Te escucho" : "Dictar";
      campo.readOnly = dictado.grabando;
    },
    onError: alError
  });
  const icono = document.getElementById("icono-microfono").content.firstElementChild.cloneNode(true);
  const boton = el("button", {
    type: "button", className: "microfono",
    onClick: () => (dictado.grabando ? dictado.detener() : dictado.iniciar(campo.value))
  }, icono, palabra);
  // Si se cambia de pantalla o se cierra el cartel mientras graba, el micrófono no queda abierto
  addEventListener("hashchange", () => dictado.detener(), { once: true });
  document.getElementById("dialogo").addEventListener("close", () => dictado.detener(), { once: true });
  return { boton, terminar: () => dictado.detenerYEsperar() };
}
