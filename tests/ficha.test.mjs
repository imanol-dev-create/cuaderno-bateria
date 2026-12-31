import test from "node:test";
import assert from "node:assert/strict";
import {
  cambiarDeDia, completarAlumno, completarDatos, crearExtra, crearMarca, cumpleDeLaSemana, datosQueFaltan, edadDe, elegirOpcion, extrasDe, identificarCancion, limpiarInstrumentos, marcarMetodo, marcasDeAlumno,
  migrarDesdeV1, nombrarLoQueFalta, partirLista, ponerBateria, ponerCumpleanos, ponerEdad, prepararCambio, sacarRetirados, separarFills, separarPedidos, sugerirCanciones, sumarCancion, textoBateria
} from "../js/ficha.js";
import { bloqueDeModulo, enTramos, itemsByRef, leerLinkDelMetodo, modulosById, obtenerEstadoEfectivo, retiradosDelMetodo, urlMetodoParaRef, vistoDelModulo } from "../js/metodo-helper.js";
import { formatearFecha, leerCumpleanos, normalizarFecha } from "../js/utils.js";

const alumno = (extra = {}) => completarAlumno({ id: "juana", nombre: "Juana Pérez", dia: "jue", orden: 0, ...extra });
const cancion = (id, titulo, extra = {}) => ({ id, titulo, artista: "", fecha: "", nivel: 0, nota: "", ...extra });

/** Aplica las operaciones sobre una copia del estado, como lo haría la base de datos. */
function aplicar(estado, ops) {
  const nuevo = { alumnos: [...estado.alumnos], marcas: [...estado.marcas] };
  const clave = { alumnos: "id", marcas: "key" };
  for (const o of ops) {
    const key = o.op === "put" ? o.value[clave[o.store]] : o.key;
    nuevo[o.store] = nuevo[o.store].filter((r) => r[clave[o.store]] !== key);
    if (o.op === "put") nuevo[o.store].push(o.value);
  }
  return nuevo;
}

/** Marca una cosa tras otra, como si se fueran haciendo clics. */
function marcar(pedidos, estado = { alumnos: [alumno()], marcas: [] }) {
  return pedidos.reduce((e, p) => aplicar(e, prepararCambio(marcarMetodo(e, "juana", { alcance: "ritmos", estado: "bien", nota: "", ...p }), e).ops), estado);
}
const ver = (estado, modulo) => vistoDelModulo(modulosById.get(modulo), marcasDeAlumno(estado.marcas, "juana"));
const numeros = (estado, modulo) => ver(estado, modulo)?.vistos.map((v) => v.n) || [];

test("marcar: bloques enteros y números sueltos", () => {
  const e = marcar([
    { modulo: "inicial", alcance: "modulo" }, { modulo: "bombo-uno-y-tres", alcance: "modulo" }, { modulo: "sin-bombo-en-el-tres", alcance: "modulo" },
    ...[1, 2, 3, 8].map((n) => ({ modulo: "bombo-y-del-dos", numeros: [n] }))
  ]);
  for (const id of ["inicial", "bombo-uno-y-tres", "sin-bombo-en-el-tres"]) assert.equal(ver(e, id).completo, true);
  assert.deepEqual(numeros(e, "bombo-y-del-dos"), [1, 2, 3, 8]);
  assert.equal(ver(e, "jazz"), null);
});

test("marcar: los tres clics, y sacar uno de un bloque entero", () => {
  const uno = marcar([{ modulo: "shuffle", numeros: [5] }]);
  const dos = marcar([{ modulo: "shuffle", numeros: [5], estado: "proceso" }], uno);
  assert.equal(ver(dos, "shuffle").vistos[0].estado, "proceso");
  assert.equal(marcar([{ modulo: "shuffle", numeros: [5], estado: "nada" }], dos).marcas.length, 0);
  assert.deepEqual(numeros(marcar([{ modulo: "inicial", alcance: "modulo" }, { modulo: "inicial", numeros: [6], estado: "nada" }]), "inicial"), [1, 2, 3, 4, 5]);
});

test("marcar: frases, bloques de adentro y borrar todo", () => {
  const e = marcar([{ modulo: "bombo-semis", alcance: "grupo", grupo: 3 }, { modulo: "bombo-semis", grupo: 5, numeros: [1, 2] }, { modulo: "shuffle", alcance: "bloque", bloqueLista: "2" }]);
  assert.deepEqual(ver(e, "bombo-semis").grupos.map((g) => [g.grupo.n, g.completo, g.vistos.length]), [[3, true, 8], [5, false, 2]]);
  assert.deepEqual([numeros(e, "shuffle")[0], numeros(e, "shuffle").length], [13, 12]);
  const sinFrase = marcar([{ modulo: "bombo-semis", alcance: "grupo", grupo: 3, estado: "nada" }], e);
  assert.deepEqual(ver(sinFrase, "bombo-semis").grupos.map((g) => g.grupo.n), [5]);
  assert.equal(marcar([{ modulo: "bombo-semis", alcance: "modulo", estado: "nada" }, { modulo: "shuffle", alcance: "modulo", estado: "nada" }], e).marcas.length, 0);
});

test("marcar todo no borra las aclaraciones de cada número", () => {
  const e = marcar([{ modulo: "mas-fills", numeros: [8], nota: "semicorcheas constantes" }, { modulo: "mas-fills", numeros: [9], estado: "proceso", nota: "le cuesta" }, { modulo: "mas-fills", alcance: "modulo" }]);
  assert.equal(ver(e, "mas-fills").completo, true);
  assert.deepEqual(ver(e, "mas-fills").vistos.filter((v) => v.nota).map((v) => [v.n, v.estado, v.nota]), [[8, "bien", "semicorcheas constantes"], [9, "bien", "le cuesta"]]);
});

test("marcar: en Fills, los números arrancan de nuevo en cada figura", () => {
  const e = marcar([{ modulo: "fills", alcance: "grupo", grupo: 2 }, { modulo: "fills", grupo: 3, numeros: [1, 13], estado: "proceso" }]);
  assert.deepEqual(ver(e, "fills").grupos.map((g) => [g.grupo.nombre, g.completo, g.vistos.map((v) => v.ref)]).slice(1), [["Cuatro semis", false, ["r1102", "r1519"]]]);
  assert.equal(ver(e, "fills").grupos[0].completo, true);
  assert.equal(ver(marcar([{ modulo: "fills", alcance: "grupo", grupo: 2, estado: "nada" }], e), "fills").vistos.length, 2);
});

test("Ostinatos: de cada uno se marcan sus 78 ritmos, de a uno, por etapa o todos", () => {
  const mod = modulosById.get("ostinatos");
  assert.deepEqual([mod.grupos.length, ...new Set(mod.grupos.map((g) => g.items.length))], [7, 78]);
  assert.deepEqual(mod.bloques.map((b) => [b.nombre, b.desde, b.hasta]),
    [["Bombo en 1 y 3", 1, 18], ["Sin bombo en el 3", 19, 26], ["Bombo en la y del 2", 27, 34], ["En negras", 35, 48], ["Tambor variado", 49, 78]]);
  assert.match(urlMetodoParaRef(mod.grupos[4].items[77].ref), /#sil3-r67$/);

  const e = marcar([
    { modulo: "ostinatos", grupo: 1, numeros: [27], estado: "proceso", nota: "se apura" }, { modulo: "ostinatos", grupo: 1, numeros: [30] },
    { modulo: "ostinatos", alcance: "bloque", bloqueLista: 1, grupo: 1 }, { modulo: "ostinatos", alcance: "grupo", grupo: 3 }
  ]);
  const [negras, semis] = ver(e, "ostinatos").grupos;
  assert.deepEqual([negras.grupo.nombre, negras.completo, enTramos(negras.vistos).map((v) => v.n)], ["Negras", false, ["1 a 18", 27, 30]]);
  assert.deepEqual([semis.grupo.nombre, semis.completo], ["4 semicorcheas", true]);
  // Marcar el bloque entero no se lleva la aclaración de uno, y se puede borrar entero
  const con27 = marcar([{ modulo: "ostinatos", alcance: "bloque", bloqueLista: 3, grupo: 1 }], e);
  assert.deepEqual(ver(con27, "ostinatos").grupos[0].vistos.find((v) => v.n === 27), { ref: "negras-r19", n: 27, nombre: "", grupo: 1, estado: "bien", nota: "se apura" });
  assert.deepEqual(ver(marcar([{ modulo: "ostinatos", alcance: "bloque", bloqueLista: 3, grupo: 1, estado: "nada" }], con27), "ostinatos").grupos[0].vistos.length, 18);

  // Quien tenía marcado el ostinato, de cuando no se veían sus ritmos, lo sigue teniendo
  const antes = ver({ marcas: [crearMarca("juana", "ostinato-sil3", "bien", "despacio")] }, "ostinatos").grupos;
  assert.deepEqual(antes.map((g) => [g.grupo.nombre, g.completo, g.nota]), [["Silencio en la 3ª", true, "despacio"]]);
});

test("canciones que pidió: una por coma, salvo que la coma sea del título", () => {
  const titulos = (texto) => separarPedidos(texto, [alumno({ repertorio: [cancion("1", "Hello, Goodbye")] })]).map((c) => c.titulo);
  assert.deepEqual(titulos("genesis, nada es para siempre"), ["Génesis", "Nada es para siempre"]);
  assert.deepEqual(titulos("flaca,, creep ,"), ["Flaca", "Creep"]);
  assert.deepEqual(titulos("hello, goodbye"), ["Hello, Goodbye"]);
  assert.deepEqual(titulos("una que no conoce nadie"), ["Una que no conoce nadie"]);
  assert.deepEqual(titulos(","), []);
});

test("Fills de antes: quien tenía los 46 los conserva, y no aparece ninguno de los nuevos", () => {
  const vieja = (ref, estado, extra) => ({ ...crearMarca("juana", ref, estado), fecha: "2026-12-28", ...extra });
  const antes = {
    alumnos: [alumno()],
    marcas: [vieja("modulo-fills", "bien", { nota: "despacio" }), vieja("r1109", "proceso", { nota: "le cuesta" }), vieja("r1129", "nada"), vieja("modulo-shuffle", "bien")]
  };
  const e = separarFills(antes);
  const vistos = ["fills", "mas-fills"].flatMap((m) => ver(e, m).vistos);
  assert.equal(vistos.length, 45); // Los 46 menos el que estaba sin ver
  assert.deepEqual(vistos.filter((v) => itemsByRef.get(v.ref).desde), []);
  assert.deepEqual(vistos.filter((v) => v.estado !== "bien").map((v) => [v.ref, v.nota]), [["r1109", "le cuesta"]]);
  assert.equal(e.alumnos[0].aclaraciones.fills, "despacio");
  assert.equal(ver(e, "shuffle").completo, true);
  assert.equal(new Set(e.marcas.map((m) => m.key)).size, e.marcas.length);

  // Sin "Todo", lo marcado de a uno queda igual
  const sueltas = { alumnos: [alumno()], marcas: [vieja("r1101", "bien"), vieja("r1104", "bien")] };
  assert.deepEqual(separarFills(sueltas), sueltas);
});

test("un ejercicio que se agrega al Método después no queda marcado solo", () => {
  const mod = modulosById.get("inicial");
  const e = marcar([{ modulo: "inicial", alcance: "modulo" }]);
  mod.items.push({ ref: "nuevo-1", n: 7, nombre: "Nuevo", desde: "2999-01-01" });
  assert.deepEqual([ver(e, "inicial").completo, ver(e, "inicial").faltan], [false, [7]]);
  mod.items.pop();
});

test("si se borra un ejercicio del Método: avisa, se puede sacar, y lo demás sigue marcado", (t) => {
  const conBaja = (ref, baja) => {
    const item = itemsByRef.get(ref);
    item.baja = baja;
    t.after(() => delete item.baja);
  };
  const retirados = (e) => retiradosDelMetodo(marcasDeAlumno(e.marcas, "juana")).map((r) => r.nombre);
  const antes = marcar([{ modulo: "bombo-y-del-dos", numeros: [2, 3] }, { modulo: "inicial", alcance: "modulo" }]);
  assert.deepEqual(retirados(antes), []);

  const suelto = modulosById.get("bombo-y-del-dos").items[2];
  conBaja(suelto.ref, "2099-01-01");
  conBaja("c6", "2099-01-01");
  conBaja("c5", "2000-01-01"); // Se borró antes de marcar "Todo": nunca lo vio
  assert.deepEqual(retirados(antes), ["Inicial, clase 6 (Bombo corrido)", "Bombo en la y del 2, ritmo 3"]);
  assert.deepEqual(numeros(antes, "bombo-y-del-dos"), [2]);

  // Volver a tocar "Todo" no se lleva el aviso
  assert.equal(retirados(marcar([{ modulo: "bombo-y-del-dos", alcance: "modulo" }], antes)).length, 2);

  const { ops, deshacer } = prepararCambio(sacarRetirados(antes, ["juana"]), antes);
  const limpio = aplicar(antes, ops);
  assert.deepEqual(retirados(limpio), []);
  assert.deepEqual(numeros(limpio, "bombo-y-del-dos"), [2]);
  assert.equal(ver(limpio, "inicial").completo, true);
  assert.equal(retirados(aplicar(limpio, deshacer)).length, 2);

  // Y si se saca de la lista sin avisar, igual lo cuenta
  const suelta = aplicar(limpio, [{ store: "marcas", op: "put", value: crearMarca("juana", "r99999", "bien") }]);
  assert.deepEqual(retirados(suelta), ["un ejercicio que se borró"]);
  assert.deepEqual(retirados(aplicar(suelta, sacarRetirados(suelta, ["juana"]))), []);
});

test("Deshacer vuelve exactamente a lo anterior", () => {
  const estado = { alumnos: [alumno()], marcas: [crearMarca("juana", "modulo-inicial", "bien"), crearMarca("otro", "modulo-inicial", "bien")] };
  const foto = JSON.stringify(estado);
  const { ops, deshacer } = prepararCambio(marcarMetodo(estado, "juana", { modulo: "inicial", alcance: "modulo", estado: "nada" }), estado);
  const despues = aplicar(estado, ops);
  assert.deepEqual(despues.marcas.map((m) => m.alumnoId), ["otro"]);
  const vuelta = aplicar(despues, deshacer);
  assert.deepEqual(vuelta.marcas.map((m) => m.key).sort(), JSON.parse(foto).marcas.map((m) => m.key).sort());
  assert.equal(JSON.stringify(estado), foto);
});

test("canciones: se corrigen solas aunque estén mal escritas", () => {
  const casos = {
    "costumbres argentinas": "Costumbres argentinas", "costunbres arjentinas": "Costumbres argentinas", "de musica lijera": "De música ligera", "let it bi": "Let It Be",
    "flaca de calamaro": "Flaca", "flaca andres calamaro": "Flaca", "FLACA": "Flaca"
  };
  for (const [entra, sale] of Object.entries(casos)) {
    const c = identificarCancion(entra, "", []);
    assert.deepEqual([c.titulo, c.conocida], [sale, true], entra);
  }
  assert.deepEqual(identificarCancion("tema propio", "", []), { titulo: "Tema propio", artista: "", conocida: false });
  assert.equal(identificarCancion("tema propyo", "", [alumno({ repertorio: [cancion("1", "Tema propio")] })]).titulo, "Tema propio");
  assert.equal(identificarCancion("creep", "", []).conocida, false); // Corta y distinta: no la confunde con otra
});

test("canciones: lista pegada, sugerencias, repetidas y pedidos", () => {
  assert.deepEqual(partirLista("1. Flaca\n2) Costumbres argentinas\n- Zombie, Un vestido y un amor.\n\n"), ["Flaca", "Costumbres argentinas", "Zombie", "Un vestido y un amor"]);
  assert.deepEqual(partirLista("99 Red Balloons"), ["99 Red Balloons"]);
  const a = alumno({ pedidos: [{ id: "p", titulo: "Flaca" }] });
  assert.equal(sugerirCanciones("cost", a, [a])[0].titulo, "Costumbres argentinas");
  assert.equal(sumarCancion(a, { titulo: "Flaca", artista: "Andrés Calamaro", fecha: "2026-12" }), true);
  assert.equal(sumarCancion(a, { titulo: "flaca" }), false);
  assert.deepEqual([a.repertorio.length, a.repertorio[0].fecha, a.pedidos.length], [1, "2026-12", 0]);
  assert.ok(!sugerirCanciones("flac", a, [a]).some((c) => c.titulo === "Flaca"));
});

test("datos dictados todos juntos", () => {
  const a = alumno();
  assert.equal(datosQueFaltan(a).length, 7);
  const listo = completarDatos(a, {
    primeraClase: "2024-03", duracion: "media hora", edad: "12", cumpleanos: "14 de marzo", bateria: "electronica", bateriaDetalle: "una Alesis",
    otrosInstrumentos: "no", nivelInicial: null, pedidos: ["enter sandman"], notas: ["es zurdo", " "]
  }, [a]);
  assert.deepEqual(datosQueFaltan(a).map((d) => d.id), ["nivelInicial"]);
  assert.equal(edadDe(a.datos), 12);
  assert.match(a.datos.cumpleanos, /^14 de marzo de \d{4}$/);
  assert.equal(textoBateria(a.datos), "Tiene batería electrónica (una Alesis)");
  assert.deepEqual([a.pedidos.length, a.notas.map((n) => n.texto)], [1, ["es zurdo"]]);
  assert.ok(listo.includes("edad") && listo.includes("una canción que pidió") && !listo.includes("nivel con que llegó"));
  assert.deepEqual(completarDatos(a, {}, [a]), []);
  assert.equal(a.datos.duracion, "Media hora");
});

test("cambiar de día: queda último en el nuevo", () => {
  const a = alumno();
  const otros = [alumno({ id: "x", dia: "dom", orden: 4 })];
  cambiarDeDia(a, "dom", [a, ...otros]);
  assert.deepEqual([a.dia, a.orden], ["dom", 5]);
});

test("cada módulo cae en una columna", () => {
  const cuenta = {};
  for (const m of modulosById.values()) cuenta[bloqueDeModulo(m)] = (cuenta[bloqueDeModulo(m)] || 0) + 1;
  assert.deepEqual(cuenta, { ritmos: 16, breaks: 3, estilos: 7, tecnica: 8 });
});

test("batería: acústica o electrónica, y el detalle no se pierde", () => {
  const casos = [
    [["electronica", "una Alesis"], ["si", "electrónica", "una Alesis"]],
    [["si", "electrónica"], ["si", "electrónica", ""]],
    [["si", "acústica, una Pearl"], ["si", "acústica", "una Pearl"]],
    [["sí, una electrónica Alesis"], ["si", "electrónica", "una Alesis"]],
    [["Tiene una batería acústica"], ["si", "acústica", ""]],
    [["las dos"], ["si", "acústica y electrónica", ""]],
    [["si"], ["si", "", ""]],
    [["sí", "desde 2025"], ["si", "", "desde 2025"]],
    [["no"], ["no", "", ""]],
    [["no", "practica con palillos"], ["no", "", "practica con palillos"]]
  ];
  for (const [entra, sale] of casos) {
    const { datos } = alumno();
    ponerBateria(datos, ...entra);
    assert.deepEqual([datos.bateria, datos.bateriaTipo, datos.bateriaDetalle], sale, entra.join(" + "));
  }

  // De a partes: lo que ya se sabía queda
  const { datos } = alumno();
  ponerBateria(datos, "si", "una Roland");
  assert.ok(datosQueFaltan({ datos }).some((d) => d.id === "bateria"));
  assert.match(nombrarLoQueFalta({ datos }), /tipo de batería/);
  ponerBateria(datos, "electronica");
  assert.equal(textoBateria(datos), "Tiene batería electrónica (una Roland)");
  assert.ok(!datosQueFaltan({ datos }).some((d) => d.id === "bateria"));
  ponerBateria(datos, "si");
  assert.equal(datos.bateriaTipo, "electrónica");
  ponerBateria(datos, "no");
  assert.equal(textoBateria(datos), "No tiene batería");

  assert.equal(alumno({ datos: { bateria: "si", bateriaDetalle: "electrónica" } }).datos.bateriaTipo, "electrónica");
});

test("edad y cumpleaños se juntan, en cualquier orden, y la edad se actualiza sola", () => {
  const hoy = "2026-12-24";
  const nuevo = () => alumno().datos;

  const uno = nuevo();
  ponerCumpleanos(uno, "14/3", hoy);
  assert.deepEqual([uno.cumpleanos, edadDe(uno, hoy)], ["14 de marzo", null]);
  ponerEdad(uno, "12 años", hoy);
  assert.equal(uno.cumpleanos, "14 de marzo de 2014");
  assert.deepEqual([edadDe(uno, hoy), edadDe(uno, "2027-03-13"), edadDe(uno, "2027-03-14")], [12, 12, 13]);

  const dos = nuevo();
  ponerEdad(dos, "12", hoy);
  assert.deepEqual([edadDe(dos, hoy), edadDe(dos, "2028-01-10")], [12, 13]); // Sin el cumpleaños, suma un año por año
  ponerCumpleanos(dos, "28 de diciembre", "2027-06-01"); // La edad se había anotado antes de que cumpliera
  assert.equal(dos.cumpleanos, "28 de diciembre de 2013");

  const tres = nuevo();
  ponerCumpleanos(tres, "14 de marzo de 2012", hoy);
  assert.equal(edadDe(tres, hoy), 14);
  ponerEdad(tres, "13", hoy); // Si corrige la edad, cambia el año
  assert.equal(tres.cumpleanos, "14 de marzo de 2013");
  ponerCumpleanos(tres, "15 de marzo", hoy); // Si corrige el día, la edad queda
  assert.equal(tres.cumpleanos, "15 de marzo de 2013");
  ponerEdad(tres, "", hoy);
  assert.deepEqual([tres.cumpleanos, edadDe(tres, hoy)], ["15 de marzo", null]);
  ponerCumpleanos(tres, "", hoy);
  assert.equal(tres.cumpleanos, "");
});

test("cumpleaños: se entiende como se escriba", () => {
  const conAnio = ["24/ 12 / 2011", "24/12/2011", "24-12-2011", "24.12.2011", "24 12 2011", "24/12/11", "24 del 12 del 2011", "24 de diciembre de 2011", "el 24 de diciembre del 2011", "24 dic. 2011", "2011-12-24"];
  for (const t of conAnio) assert.deepEqual(leerCumpleanos(t), { dia: 24, mes: 12, anio: 2011 }, t);
  for (const t of ["24 / 12", "24 12", "24 del 12", "24 de diciembre", "diciembre 24"]) assert.deepEqual(leerCumpleanos(t), { dia: 24, mes: 12, anio: null }, t);
  for (const t of ["hola", "diciembre", "31/02/2011", "24/13/2011", ""]) assert.equal(leerCumpleanos(t), null, t);
  // Lo que ya se había guardado sin entender se acomoda solo al abrir la app
  const guardado = alumno({ datos: { cumpleanos: "24/ 12 / 2011" } });
  assert.deepEqual([guardado.datos.cumpleanos, edadDe(guardado.datos, "2026-12-24")], ["24 de diciembre de 2011", 15]);
  for (const t of ["03 / 2024", "3/ 3 / 2024", "marzo del 24", "3.2024"]) assert.equal(normalizarFecha(t), "2024-03", t);
});

test("duración y nivel: siempre una de las opciones", () => {
  for (const t of ["media hora", "30 min", "1/2 hora", "Media hora"]) assert.equal(elegirOpcion("duracion", t), "Media hora", t);
  for (const t of ["una hora", "1 hora", "60 minutos", "1h"]) assert.equal(elegirOpcion("duracion", t), "1 hora", t);
  for (const t of ["45 min", "", "larga"]) assert.equal(elegirOpcion("duracion", t), "", t);
  const niveles = { "desde cero": "De cero", "nunca tocó": "De cero", principiante: "Principiante", "nivel intermedio": "Intermedio", avanzado: "Avanzado", "sabía un par de ritmos": "", "": "" };
  for (const [entra, sale] of Object.entries(niveles)) assert.equal(elegirOpcion("nivelInicial", entra), sale, entra);
  // Lo que no es ninguna opción no se pierde, pero se vuelve a preguntar
  const a = alumno({ datos: { duracion: "45 min", nivelInicial: "Desde cero" } });
  assert.deepEqual([a.datos.duracion, a.datos.nivelInicial], ["45 min", "De cero"]);
  assert.ok(datosQueFaltan(a).some((d) => d.id === "duracion"));
  assert.ok(!datosQueFaltan(a).some((d) => d.id === "nivelInicial"));
});

test("primera clase: con el día o sin el día", () => {
  const primera = (primeraClase) => alumno({ datos: { primeraClase } }).datos.primeraClase;
  assert.deepEqual(["3/ 3 / 2024", "2024-03-03", "3 de marzo de 2024", "03/2024", "marzo 2024", "2024"].map(primera), ["2024-03-03", "2024-03-03", "2024-03-03", "2024-03", "2024-03", "2024"]);
  assert.deepEqual([formatearFecha("2024-03-03", true), formatearFecha("2024-03", true), formatearFecha("2024-03-03")], ["3 de marzo de 2024", "marzo de 2024", "mar 2024"]);
  assert.ok(datosQueFaltan(alumno({ datos: { primeraClase: "hace mucho" } })).some((d) => d.id === "primeraClase"));
});

test("cumpleaños: avisa toda la semana, y dice qué día", () => {
  // El 24 de diciembre de 2026 es jueves: la semana va del 21 al 27
  const aviso = (cumpleanos, hoy = "2026-12-24") => cumpleDeLaSemana({ cumpleanos }, hoy)?.texto || "";
  assert.equal(aviso("24 de diciembre de 2013"), "Hoy cumple 13");
  assert.equal(aviso("24 de diciembre"), "Hoy cumple años");
  assert.equal(aviso("22 de diciembre de 2013"), "Cumplió el martes");
  assert.equal(aviso("23/12"), "Cumplió ayer");
  assert.equal(aviso("25/12"), "Cumple mañana");
  assert.equal(aviso("27 de diciembre"), "Cumple el domingo");
  assert.equal(aviso("21 de diciembre", "2026-12-27"), "Cumplió el lunes");
  assert.equal(aviso("20 de diciembre"), "");
  assert.equal(aviso("28 de diciembre"), "");
  assert.equal(aviso(""), "");
  // Semana que cruza el año, y 29 de febrero en un año que no lo tiene
  assert.equal(aviso("2 de enero de 2014", "2026-12-30"), "Cumple el sábado");
  assert.equal(aviso("30 de diciembre", "2027-01-01"), "Cumplió el miércoles");
  assert.equal(aviso("29 de febrero de 2012", "2027-03-01"), "Hoy cumple 15");
  assert.equal(aviso("29 de febrero de 2012", "2028-02-29"), "Hoy cumple 16");
});

test("otros instrumentos: 'no' queda anotado como Ninguno", () => {
  for (const t of ["no", "No.", "ninguno", "nada", "no toca ninguno", "no toca otro instrumento"]) assert.equal(limpiarInstrumentos(t), "Ninguno", t);
  for (const t of ["guitarra", "no mucho, un poco de piano", ""]) assert.equal(limpiarInstrumentos(t), t);
});

test("fechas aproximadas", () => {
  const casos = {
    "2024": "2024", "2024-3": "2024-03", "2024-03-15": "2024-03", "03/2024": "2024-03", "15/3/2024": "2024-03",
    "marzo 2024": "2024-03", "Marzo de 2024": "2024-03", "mar 2024": "2024-03", "14 de marzo de 2024": "2024-03",
    "setiembre 2023": "2023-09", "hace como dos años": "hace como dos años", "2024-15": "2024-15", "": ""
  };
  for (const [entra, sale] of Object.entries(casos)) assert.equal(normalizarFecha(entra), sale, entra);
  assert.equal(formatearFecha("2024-03"), "mar 2024");
  assert.equal(formatearFecha("2024-03", true), "marzo de 2024");
  assert.equal(formatearFecha("hace mucho"), "hace mucho");
  assert.equal(formatearFecha("2024-15"), "2024-15");
});

test("datos de la versión anterior: el repertorio sale de las clases, en orden", () => {
  const { alumnos, marcas } = migrarDesdeV1({
    alumnos: [{
      id: "juana", nombre: "Juana", dia: "jue", orden: 2, estado: "archivado",
      ficha: { nacimiento: "", cumpleanos: "14/03", duracion: 60, bateriaEnCasa: true, nivelInicial: "Desde cero", historia: "Toca con el hermano", repertorioPrevio: ["s1"], datosCuriosos: [{ id: "d1", texto: "Le encanta Nirvana" }] }
    }],
    canciones: [{ id: "s1", titulo: "Seven Nation Army", artista: "The White Stripes" }, { id: "s2", titulo: "Flaca", artista: "" }],
    clases: [
      { id: "c2", alumnoId: "juana", fecha: "2026-12-20", items: [{ bloque: "repertorio", cancionId: "s2", texto: "Flaca", nota: "falta el final" }, { bloque: "repertorio", texto: "Tema suelto" }] },
      { id: "c1", alumnoId: "juana", fecha: "2026-11-05", items: [{ bloque: "repertorio", cancionId: "s2", texto: "Flaca" }, { bloque: "ritmos", texto: "Etapa 1" }] }
    ],
    marcas: [{ key: "juana::r1", alumnoId: "juana", ref: "r1", estado: "bien" }, { key: "juana::extra-1", alumnoId: "juana", ref: "extra-1", estado: "bien", titulo: "Groove" }],
    pedidos: [{ id: "p1", cancion: "Enter Sandman", alumnoId: "juana" }, { id: "p2", cancion: "Suelto", alumnoId: null }]
  });
  const [a] = alumnos;
  assert.deepEqual(a.repertorio.map((c) => [c.titulo, c.fecha, c.nota]), [["Seven Nation Army", "", ""], ["Flaca", "2026-11", "falta el final"], ["Tema suelto", "2026-12", ""]]);
  assert.deepEqual([a.archivado, a.datos.duracion, a.datos.bateria, a.datos.cumpleanos, a.datos.nivelInicial], [true, "1 hora", "si", "14 de marzo", "De cero"]);
  assert.deepEqual(a.notas.map((n) => n.texto), ["Toca con el hermano", "Le encanta Nirvana"]);
  assert.deepEqual(a.pedidos.map((p) => p.titulo), ["Enter Sandman"]);
  assert.equal(marcas[1].bloque, "ritmos");
});

test("guardar algo que ya estaba igual no genera cambios", () => {
  const estado = { alumnos: [alumno()], marcas: [] };
  assert.equal(prepararCambio([{ store: "alumnos", op: "put", value: alumno() }], estado).ops.length, 0);
});

test("Folklore: Chacarera y Zamba se marcan por separado, sin tocar lo que ya estaba", () => {
  let e = { marcas: [] };
  const marcar = (pedido) => {
    e = { marcas: marcarMetodo(e, "a", { modulo: "folklore", estado: "bien", ...pedido }).filter((o) => o.op === "put").map((o) => o.value) };
    return e.marcas.map((m) => m.ref).sort();
  };
  assert.deepEqual(marcar({ alcance: "ritmos", numeros: [8, 9] }), ["r1008", "r1009"]);
  assert.deepEqual(marcar({ alcance: "bloque", bloqueLista: 2 }), ["r1008", "r1009", "r1014", "r1015", "r1016", "r1017"]);
  assert.equal(marcar({ alcance: "bloque", bloqueLista: 1 }).length, 17);
});

test("Bombo en seis módulos: lo de antes queda igual y los 19 nuevos aparecen sin marcar", () => {
  const deAntes = Array.from({ length: 15 }, (_, i) => `r${1321 + i}`);
  const bombo = modulosById.get("tecnica-bombo");
  const todos = bombo.grupos.flatMap((g) => g.items);
  assert.deepEqual(bombo.grupos.map((g) => g.items.length), [6, 7, 5, 6, 6, 4]);
  assert.deepEqual(todos.filter((it) => !it.desde).map((it) => it.ref).sort(), deAntes);
  const estados = (marcas) => Object.fromEntries(todos.map((it) => [it.ref, obtenerEstadoEfectivo(it.ref, marcasDeAlumno(marcas, "a")).estado]));
  const suelta = (ref, estado, fecha, nota = "") => ({ ...crearMarca("a", ref, estado, nota), fecha });

  // Marcados de a uno: cada uno con lo suyo
  const deAUno = [suelta("r1327", "bien", "2026-12-25"), suelta("r1328", "proceso", "2026-12-28", "se apura")];
  assert.deepEqual(Object.entries(estados(deAUno)).filter(([, e]) => e !== "nada"), [["r1328", "proceso"], ["r1327", "bien"]]);

  // Bombo entero, de antes o de ese mismo día pero antes del cambio (guardaba solo el día), con una excepción
  for (const fecha of ["2026-12-25", "2026-12-30"]) {
    const e = estados([suelta("modulo-tecnica-bombo", "bien", fecha), suelta("r1335", "nada", fecha)]);
    for (const it of todos) assert.equal(e[it.ref], it.desde || it.ref === "r1335" ? "nada" : "bien", `${it.ref}, ${fecha}`);
  }

  // "Todo" de ahora sí los cubre a los 34, y el de un módulo, a los suyos. Lo que decía cada uno no se pierde
  const ahora = (marcas, pedido) => marcarMetodo({ marcas }, "a", { modulo: "tecnica-bombo", estado: "bien", ...pedido }).filter((o) => o.op === "put").map((o) => o.value);
  const entero = ahora(deAUno, { alcance: "modulo" });
  assert.ok(Object.values(estados(entero)).every((e) => e === "bien"));
  assert.equal(entero.find((m) => m.ref === "r1328").nota, "se apura");
  assert.equal(ahora([suelta("modulo-tecnica-bombo", "bien", "2026-12-25", "con el talón")], { alcance: "modulo" })[0].nota, "con el talón");
  const elDos = estados(ahora([suelta("modulo-tecnica-bombo", "bien", "2026-12-25")], { alcance: "grupo", grupo: 2 }));
  assert.deepEqual(todos.filter((it) => elDos[it.ref] === "nada").map((it) => it.ref), todos.filter((it) => it.desde && !bombo.grupos[1].items.includes(it)).map((it) => it.ref));
});

test("Más fills con flam y Técnica · Flam: aparecen sin marcar, también en quien tenía todo", () => {
  const [masFills, flam] = [modulosById.get("mas-fills"), modulosById.get("flam")];
  assert.deepEqual(flam.items.map((it) => it.ref), ["r1571", "r1572", "r1573", "r1574", "r1575", "r1576"]);
  assert.deepEqual(masFills.items.filter((it) => it.desde).map((it) => [it.ref, it.n]), [22, 23, 24, 25, 26, 27].map((n) => [`r${1555 + n}`, n]));
  const antes = [{ ...crearMarca("a", "modulo-mas-fills", "bien", "le encantan"), fecha: "2026-12-30T23:10:00-03:00" }];
  const v = vistoDelModulo(masFills, marcasDeAlumno(antes, "a"));
  assert.equal(v.vistos.length, 21);
  assert.deepEqual(v.faltan, [22, 23, 24, 25, 26, 27]);
  const ahora = marcarMetodo({ marcas: antes }, "a", { modulo: "mas-fills", alcance: "modulo", estado: "bien" }).map((o) => o.value);
  assert.equal(vistoDelModulo(masFills, marcasDeAlumno(ahora, "a")).completo, true);
  assert.equal(ahora[0].nota, "le encantan");
});

test("el link de un ritmo del creador queda entero, con su nombre, y siempre abre el Método", () => {
  const base = "https://imanol-dev-create.github.io/metodo-bateria/";
  const v2 = "#crear-v2-2hkh02hsh02hkh02hsh0-92bpm~Rock_con_fill_%C2%A1ya%21";
  for (const [texto, nombre, link] of [
    [base + v2, "Rock con fill ¡ya!", base + v2],
    [`${base}?v=2#crear-corcheas-1000200010002000`, "Ritmo del creador", `${base}#crear-corcheas-1000200010002000`],
    [`Groove de Juana ${base}${v2}`, "Groove de Juana", base + v2],
    ["#crear-corcheas-1000200010002000", "Ritmo del creador", `${base}#crear-corcheas-1000200010002000`],
    [`${base}#seq=1-44-7-ride-92bpm`, "Ritmo del Método", `${base}#seq=1-44-7-ride-92bpm`],
    [`https://otra-pagina.com/metodo-bateria/${v2}`, "Rock con fill ¡ya!", base + v2],
    [`${base}#crear-v2-2hkh0~mal%`, "Ritmo del creador", `${base}#crear-v2-2hkh0~mal%`]
  ]) {
    assert.deepEqual(leerLinkDelMetodo(texto), { nombre, link }, texto);
    const extra = crearExtra("a", texto, "ritmos");
    assert.deepEqual([extra.titulo, extra.link], [nombre, link]);
  }
  assert.equal(leerLinkDelMetodo("Break de la murga #2"), null);
  assert.ok(!("link" in crearExtra("a", "Break de la murga", "breaks")));
});

test("lo de Fuera del Método queda en el orden en que se sumó, aunque la base lo devuelva mezclado", () => {
  const extra = (ref, fecha, bloque = "ritmos") => ({ key: `juana::${ref}`, alumnoId: "juana", ref, estado: "bien", titulo: ref, bloque, fecha });
  const marcas = marcasDeAlumno([
    extra("extra-c", "2026-12-31T10:00:05-03:00"), extra("extra-a", "2026-12-31T10:00:09-03:00"), extra("extra-b", "2026-12-28"), extra("extra-d", "2026-12-30", "breaks"),
    { key: "juana::extra-z", alumnoId: "juana", ref: "extra-z", estado: "bien", titulo: "de antes, sin fecha", bloque: "ritmos" }, crearMarca("juana", "r1", "bien")
  ], "juana");
  assert.deepEqual(extrasDe(marcas, "ritmos").map((m) => m.ref), ["extra-z", "extra-b", "extra-c", "extra-a"]);
  assert.equal(extrasDe(marcas).length, 5);
});
