import test from "node:test";
import assert from "node:assert/strict";
import {
  completarAlumno, crearMarca, datosQueFaltan, edadDe, identificarCancion, limpiarInstrumentos, marcasDeAlumno,
  migrarDesdeV1, nombrarLoQueFalta, planificar, ponerBateria, ponerCumpleanos, ponerEdad, prepararCambio, textoBateria
} from "../js/ficha.js";
import { construirSystemPrompt } from "../data/reglas-ia.js";
import { bloqueDeModulo, modulosById, vistoDelModulo } from "../js/metodo-helper.js";
import { formatearFecha, hoyLocal, normalizarFecha } from "../js/utils.js";

const MES = hoyLocal().slice(0, 7);
const alumno = (extra = {}) => completarAlumno({ id: "juana", nombre: "Juana Pérez", dia: "jue", orden: 0, ...extra });
const cancion = (id, titulo, extra = {}) => ({ id, titulo, artista: "", fecha: "", nivel: 0, nota: "", ...extra });

/** Aplica el plan sobre una copia del estado, como lo haría la base de datos. */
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

function dictar(acciones, estado = { alumnos: [alumno()], marcas: [] }, opciones = {}) {
  const res = planificar(acciones, { estado, alumnoActivoId: "juana", ...opciones });
  if (!res.ok) return res;
  const despues = aplicar(estado, res.plan.ops);
  return { ...res, despues, juana: despues.alumnos.find((a) => a.id === "juana") };
}

const numerosVistos = (estado, modulo, alumnoId = "juana") =>
  vistoDelModulo(modulosById.get(modulo), marcasDeAlumno(estado.marcas, alumnoId))?.vistos.map((v) => v.n) || [];

test("repertorio: suma en orden, con fecha de hoy, nivel y aclaración", () => {
  const { juana } = dictar([
    { tipo: "cancion", titulo: "seven nation army" },
    { tipo: "cancion", titulo: "persiana americana", nivel: 1, nota: "solo la primera parte", fecha: "hoy" }
  ]);
  assert.deepEqual(juana.repertorio.map((c) => c.titulo), ["Seven nation army", "Persiana americana"]);
  assert.equal(juana.repertorio[0].fecha, "");
  assert.deepEqual([juana.repertorio[1].fecha, juana.repertorio[1].nivel, juana.repertorio[1].nota], [MES, 1, "solo la primera parte"]);
});

test("repertorio: repetir una canción la actualiza, no la duplica ni le cambia la fecha", () => {
  const estado = { alumnos: [alumno({ repertorio: [cancion("1", "Flaca", { fecha: "2024-05", nivel: 2, nota: "le cuesta el final" })] })], marcas: [] };
  const { juana } = dictar([{ tipo: "cancion", titulo: "FLACA", nivel: 4, fecha: "hoy" }], estado);
  assert.equal(juana.repertorio.length, 1);
  assert.deepEqual({ ...juana.repertorio[0] }, cancion("1", juana.repertorio[0].titulo, { fecha: "2024-05", nivel: 4 }));
});

test("los títulos se escriben como en el catálogo o como ya los tiene otro alumno", () => {
  assert.equal(identificarCancion("let it be", "", []).titulo, "Let It Be");
  assert.equal(identificarCancion("TEMA PROPIO", "", [alumno({ repertorio: [cancion("1", "Tema Propio")] })]).titulo, "Tema Propio");
});

test("repertorio: cambiar de lugar, corregir por código y quitar", () => {
  const repertorio = [cancion("1", "Tema A"), cancion("2", "Tema B"), cancion("3", "Tema C")];
  const estado = { alumnos: [alumno({ repertorio })], marcas: [] };
  const tablas = { alumnos: {}, canciones: { c1: "1", c2: "2", c3: "3" } };
  const { juana } = dictar([
    { tipo: "cancion", cancionId: "c3", posicion: 1 },
    { tipo: "cancion", cancionId: "c1", titulo: "Tema Nuevo" },
    { tipo: "quitarCancion", cancionId: "c2" }
  ], estado, { tablas });
  assert.deepEqual(juana.repertorio.map((c) => [c.id, c.titulo]), [["3", "Tema C"], ["1", "Tema Nuevo"]]);
});

test("pedidos: sumar la canción al repertorio la saca de los pedidos", () => {
  const pedido = dictar([{ tipo: "pedido", titulo: "Enter Sandman" }]);
  assert.equal(pedido.juana.pedidos.length, 1);
  const { juana } = dictar([{ tipo: "cancion", titulo: "enter sandman", fecha: "hoy" }], pedido.despues);
  assert.deepEqual([juana.pedidos.length, juana.repertorio.length], [0, 1]);
});

test("Método: números sueltos, módulo entero con excepción y aclaraciones", () => {
  const { despues, juana, plan } = dictar([
    { tipo: "metodo", modulo: "shuffle", alcance: "ritmos", numeros: [1, 2, 3, 4, 5], notaModulo: "recién empezamos" },
    { tipo: "metodo", modulo: "bombo-uno-y-tres", alcance: "modulo", estado: "bien", menos: [9], menosEstado: "proceso", menosNota: "le cuesta el bombo" },
    { tipo: "metodo", modulo: "fills", alcance: "ritmos", numeros: [8], nota: "semicorcheas constantes" }
  ]);
  assert.deepEqual(numerosVistos(despues, "shuffle"), [1, 2, 3, 4, 5]);
  assert.equal(juana.aclaraciones.shuffle, "recién empezamos");
  const etapa2 = vistoDelModulo(modulosById.get("bombo-uno-y-tres"), marcasDeAlumno(despues.marcas, "juana"));
  assert.equal(etapa2.completo, true);
  assert.deepEqual(etapa2.vistos.filter((v) => v.estado === "proceso").map((v) => [v.n, v.nota]), [[9, "le cuesta el bombo"]]);
  assert.deepEqual([...new Set(plan.renglones.map((r) => r.bloque))], ["ritmos", "breaks"]);
});

test("Método: 'sin ver' borra la marca, y dentro de un módulo entero deja la excepción", () => {
  const uno = dictar([{ tipo: "metodo", modulo: "shuffle", numeros: [1, 2] }]);
  const dos = dictar([{ tipo: "metodo", modulo: "shuffle", numeros: [2], estado: "nada" }], uno.despues);
  assert.deepEqual(numerosVistos(dos.despues, "shuffle"), [1]);
  assert.equal(dos.despues.marcas.length, 1);

  const todo = dictar([{ tipo: "metodo", modulo: "inicial", alcance: "modulo" }]);
  const menos = dictar([{ tipo: "metodo", modulo: "inicial", numeros: [6], estado: "nada" }], todo.despues);
  assert.deepEqual(numerosVistos(menos.despues, "inicial"), [1, 2, 3, 4, 5]);
});

test("Método: lo que no vio no aparece, y las frases se muestran por separado", () => {
  const { despues } = dictar([{ tipo: "metodo", modulo: "bombo-semis", alcance: "grupo", grupo: 3 }, { tipo: "metodo", modulo: "bombo-semis", grupo: 5, numeros: [1, 2] }]);
  const marcas = marcasDeAlumno(despues.marcas, "juana");
  assert.equal(vistoDelModulo(modulosById.get("jazz"), marcas), null);
  const v = vistoDelModulo(modulosById.get("bombo-semis"), marcas);
  assert.deepEqual(v.grupos.map((g) => [g.grupo.n, g.completo, g.vistos.length]), [[3, true, 8], [5, false, 2]]);
});

test("Método: bloques, frases y etapas enteras, aunque la IA lo mande medio mal", () => {
  const casos = [
    // Una etapa sin bloques adentro: "el bloque 1" es la etapa entera
    [{ modulo: "inicial", alcance: "modulo" }, "Etapa 1 · Inicial · todo"],
    [{ modulo: "inicial", alcance: "bloque", bloqueLista: "1" }, "Etapa 1 · Inicial · todo"],
    [{ modulo: "inicial", alcance: "bloque" }, "Etapa 1 · Inicial · todo"],
    [{ modulo: "inicial", alcance: "grupo", grupo: 1 }, "Etapa 1 · Inicial · todo"],
    [{ modulo: "inicial", alcance: "bloque", numeros: [1, 2] }, "Etapa 1 · Inicial · 1 y 2"],
    [{ modulo: "1", alcance: "modulo" }, "Etapa 1 · Inicial · todo"],
    [{ modulo: "Etapa 2", alcance: "modulo" }, "Etapa 2 · Bombo en 1 y 3 · todo"],
    [{ modulo: "bloque 3", alcance: "bloque" }, "Etapa 3 · Sin bombo en el 3 · todo"],
    [{ modulo: "Palillos", alcance: "modulo" }, "Palillos · todo"],
    [{ modulo: "inicial", alcance: "bloque", bloqueLista: "2" }, "Etapa 2 · Bombo en 1 y 3 · todo"],
    [{ modulo: "inicial", alcance: "bloque", bloqueLista: "4", numeros: [1, 2, 3, 8] }, "Etapa 4 · Bombo en la y del 2 · 1, 2, 3 y 8"],
    [{ modulo: "inicial", alcance: "bloque", bloqueLista: "13" }, "Etapa 13 · Shuffle · todo"],
    [{ modulo: "bombo-y-del-dos", alcance: "ritmos", grupo: 1, numeros: [1, 2, 3, 8] }, "Etapa 4 · Bombo en la y del 2 · 1, 2, 3 y 8"],
    [{ modulo: "bombo-y-del-dos", alcance: "bloque", bloqueLista: "4", numeros: [1, 2, 3, 8] }, "Etapa 4 · Bombo en la y del 2 · 1, 2, 3 y 8"],
    // Como lo pide la IA ahora
    [{ tipo: "metodoCompleto", modulo: "inicial" }, "Etapa 1 · Inicial · todo"],
    [{ tipo: "metodoCompleto", modulo: "bombo-y-del-dos", numeros: [1, 2, 3, 8] }, "Etapa 4 · Bombo en la y del 2 · 1, 2, 3 y 8"],
    [{ tipo: "metodoCompleto", modulo: "bombo-y-del-dos", numeros: [1, 2, 3, 4, 5, 6, 7, 8] }, "Etapa 4 · Bombo en la y del 2 · todo"],
    [{ tipo: "metodoParte", modulo: "shuffle", parte: "2" }, "Etapa 13 · Shuffle · 13 a 24"],
    [{ tipo: "metodoParte", modulo: "bombo-semis", parte: "frase 3" }, "Etapa 9 · Bombo en semis · Frase 3 · todo"],
    [{ modulo: "bombo-semis", parte: "3", numeros: [1, 2] }, "Etapa 9 · Bombo en semis · Frase 3 · 1 y 2"],
    // Un bloque de adentro
    [{ modulo: "shuffle", alcance: "bloque", bloqueLista: "2" }, "Etapa 13 · Shuffle · 13 a 24"],
    [{ modulo: "shuffle", alcance: "grupo", grupo: 2 }, "Etapa 13 · Shuffle · 13 a 24"],
    [{ modulo: "shuffle", alcance: "bloque", numeros: [2] }, "Etapa 13 · Shuffle · 13 a 24"],
    [{ modulo: "fills", alcance: "bloque", bloqueLista: "En el 4" }, "Fills · 1 a 4"],
    // Frases y bloques de las Etapas 9 y 10
    [{ modulo: "bombo-semis", grupo: 3 }, "Etapa 9 · Bombo en semis · Frase 3 · todo"],
    [{ modulo: "bombo-semis", alcance: "bloque", bloqueLista: "frase 3" }, "Etapa 9 · Bombo en semis · Frase 3 · todo"],
    [{ modulo: "bombo-semis", alcance: "grupo", numeros: [1, 2] }, "Etapa 9 · Bombo en semis · Frase 1 · todo / Etapa 9 · Bombo en semis · Frase 2 · todo"],
    [{ modulo: "bombo-semis", grupo: 3, numeros: [1, 2] }, "Etapa 9 · Bombo en semis · Frase 3 · 1 y 2"],
    [{ modulo: "tambor-semis", alcance: "bloque", bloqueLista: "1" }, "Etapa 10 · Tambor en semis · Bloque 1 · todo"]
  ];
  for (const [accion, espera] of casos) {
    const res = dictar([{ tipo: "metodo", estado: "bien", ...accion }]);
    const sale = res.ok ? res.plan.renglones.map((x) => x.texto).join(" / ") : res.error;
    if (espera instanceof RegExp) assert.match(sale, espera, JSON.stringify(accion));
    else assert.equal(sale, espera, JSON.stringify(accion));
  }
  // Si la IA se olvida de decir que era entero, alcanza con lo que dictó
  const dicho = "El bloque 1 inicial ya lo tiene completo, el bloque dos también está completo";
  const olvido = dictar([{ tipo: "metodo", modulo: "inicial" }, { tipo: "metodo", modulo: "bombo-uno-y-tres", numeros: [] }], undefined, { dicho });
  assert.deepEqual(olvido.plan.renglones.map((x) => x.texto), ["Etapa 1 · Inicial · todo", "Etapa 2 · Bombo en 1 y 3 · todo"]);
  assert.equal(dictar([{ tipo: "metodo", modulo: "shuffle" }], undefined, { dicho: "vimos algo de shuffle, todavía le cuesta" }).ok, false);
  // Lo que no se puede saber, se pregunta
  assert.match(dictar([{ tipo: "metodo", modulo: "shuffle" }]).error, /¿Qué números de Etapa 13.*todo/);
  assert.equal(dictar([{ tipo: "metodo", modulo: "shuffle", alcance: "bloque", bloqueLista: "9" }]).ok, false);
  assert.equal(dictar([{ tipo: "metodo", modulo: "99", alcance: "modulo" }]).ok, false);
});

test("la frase de Imanol: bloques 1, 2 y 3 completos, y del 4 hasta el 3 más el 8", () => {
  const ejemplo = construirSystemPrompt("", "").split("\n").find((l) => l.includes('"numeros":[1,2,3,8]'));
  const { despues } = dictar(JSON.parse(ejemplo).acciones);
  const ver = (id) => vistoDelModulo(modulosById.get(id), marcasDeAlumno(despues.marcas, "juana"));
  for (const id of ["inicial", "bombo-uno-y-tres", "sin-bombo-en-el-tres"]) assert.equal(ver(id).completo, true);
  assert.deepEqual(ver("bombo-y-del-dos").vistos.map((v) => v.n), [1, 2, 3, 8]);
  assert.equal(despues.marcas.length, 7);
});

test("un número que no existe frena todo el lote", () => {
  const res = dictar([{ tipo: "cancion", titulo: "Flaca" }, { tipo: "metodo", modulo: "inicial", numeros: [40] }]);
  assert.equal(res.ok, false);
  assert.match(res.error, /40/);
});

test("cada módulo cae en una columna", () => {
  const cuenta = {};
  for (const m of modulosById.values()) cuenta[bloqueDeModulo(m)] = (cuenta[bloqueDeModulo(m)] || 0) + 1;
  assert.deepEqual(cuenta, { ritmos: 16, breaks: 2, estilos: 7, tecnica: 7 });
});

test("ejercicios que no están en el Método", () => {
  const uno = dictar([{ tipo: "extra", titulo: "Break de la murga", bloque: "breaks", nota: "lo inventamos" }]);
  assert.deepEqual([uno.despues.marcas[0].titulo, uno.despues.marcas[0].bloque], ["Break de la murga", "breaks"]);
  const dos = dictar([{ tipo: "extra", titulo: "break de la murga", estado: "proceso" }], uno.despues);
  assert.deepEqual([dos.despues.marcas.length, dos.despues.marcas[0].bloque, dos.despues.marcas[0].estado], [1, "breaks", "proceso"]);
  assert.equal(dictar([{ tipo: "extra", titulo: "Break de la murga", estado: "nada" }], uno.despues).despues.marcas.length, 0);
});

test("datos, notas y lo que falta", () => {
  assert.equal(datosQueFaltan(alumno()).length, 7);
  const { juana } = dictar([
    { tipo: "dato", campo: "primeraClase", valor: "marzo de 2024" },
    { tipo: "dato", campo: "bateria", valor: "sí", nota: "eléctrica" },
    { tipo: "nota", nota: "Se frustra si vamos rápido" },
    { tipo: "nota", nota: "se frustra si vamos rapido" }
  ]);
  assert.deepEqual([juana.datos.primeraClase, juana.datos.bateria, juana.datos.bateriaTipo, juana.datos.bateriaDetalle], ["2024-03", "si", "electrónica", ""]);
  assert.equal(juana.notas.length, 1);
  assert.equal(datosQueFaltan(juana).length, 5);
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

test("otros instrumentos: 'no' queda anotado como Ninguno", () => {
  for (const t of ["no", "No.", "ninguno", "nada", "no toca ninguno", "no toca otro instrumento"]) assert.equal(limpiarInstrumentos(t), "Ninguno", t);
  for (const t of ["guitarra", "no mucho, un poco de piano", ""]) assert.equal(limpiarInstrumentos(t), t);
});

test("dictar edad, cumpleaños e instrumentos juntos", () => {
  const { juana, plan } = dictar([
    { tipo: "dato", campo: "edad", valor: "12" },
    { tipo: "dato", campo: "cumpleanos", valor: "14 de marzo" },
    { tipo: "dato", campo: "otrosInstrumentos", valor: "no toca ninguno" }
  ]);
  assert.match(juana.datos.cumpleanos, /^14 de marzo de \d{4}$/);
  assert.equal(edadDe(juana.datos), 12);
  assert.equal(juana.datos.otrosInstrumentos, "Ninguno");
  assert.deepEqual(plan.renglones.slice(0, 2).map((r) => r.nota), ["", "12 años"]);
});

test("alumno nuevo: lo que sigue es para él, y no se repiten nombres", () => {
  const { plan, despues, juana } = dictar([
    { tipo: "crearAlumno", nombre: "Bruno Gómez", dia: "mar" },
    { tipo: "cancion", titulo: "Flaca" },
    { tipo: "metodo", modulo: "inicial", alcance: "modulo" }
  ]);
  const bruno = despues.alumnos.find((a) => a.nombre === "Bruno Gómez");
  assert.equal(plan.abrir, bruno.id);
  assert.equal(bruno.repertorio.length, 1);
  assert.equal(juana.repertorio.length, 0);
  assert.equal(numerosVistos(despues, "inicial", bruno.id).length, 6);
  assert.equal(dictar([{ tipo: "crearAlumno", nombre: "juana perez" }]).ok, false);
});

test("otro alumno por su código, y pasar de fijo a esporádico y vuelta", () => {
  const estado = { alumnos: [alumno(), alumno({ id: "lucas", nombre: "Lucas" })], marcas: [] };
  const tablas = { alumnos: { a1: "juana", a2: "lucas" }, canciones: {} };
  const uno = dictar([{ tipo: "cancion", titulo: "Flaca", alumnoId: "a2" }, { tipo: "moverAlumno", dia: "esporadico" }], estado, { tablas });
  assert.equal(uno.despues.alumnos.find((a) => a.id === "lucas").repertorio.length, 1);
  assert.deepEqual([uno.juana.dia, uno.juana.repertorio.length], ["esporadico", 0]);
  assert.equal(dictar([{ tipo: "moverAlumno", dia: "dom" }], uno.despues, { tablas }).juana.dia, "dom");
  assert.equal(dictar([{ tipo: "cancion", titulo: "Flaca", alumnoId: "a9" }], estado, { tablas }).ok, false);
});

test("planificar no toca los datos, y Deshacer vuelve exactamente a lo anterior", () => {
  const estado = { alumnos: [alumno({ repertorio: [cancion("1", "Flaca")] })], marcas: [crearMarca("juana", "modulo-inicial", "bien")] };
  const foto = JSON.stringify(estado);
  const { plan, despues } = dictar([
    { tipo: "cancion", titulo: "Flaca", nivel: 3 },
    { tipo: "metodo", modulo: "inicial", alcance: "modulo", estado: "nada" },
    { tipo: "crearAlumno", nombre: "Bruno" }
  ], estado);
  assert.equal(JSON.stringify(estado), foto);
  assert.equal(despues.marcas.length, 0);
  assert.equal(JSON.stringify(aplicar(despues, plan.deshacer)), foto);
});

test("guardar algo que ya estaba igual no genera cambios", () => {
  const estado = { alumnos: [alumno()], marcas: [] };
  assert.equal(prepararCambio([{ store: "alumnos", op: "put", value: alumno() }], estado).ops.length, 0);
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
  assert.deepEqual([a.archivado, a.datos.duracion, a.datos.bateria, a.datos.cumpleanos, a.datos.nivelInicial], [true, "1 hora", "si", "14 de marzo", "Desde cero"]);
  assert.deepEqual(a.notas.map((n) => n.texto), ["Toca con el hermano", "Le encanta Nirvana"]);
  assert.deepEqual(a.pedidos.map((p) => p.titulo), ["Enter Sandman"]);
  assert.equal(marcas[1].bloque, "ritmos");
});

test("los ejemplos que se le muestran a la IA son acciones válidas", () => {
  const ejemplos = construirSystemPrompt("", "").split("\n").filter((l) => l.startsWith('{"acciones"'));
  assert.equal(ejemplos.length, 8);
  for (const ejemplo of ejemplos.map((l) => JSON.parse(l))) {
    if (ejemplo.pregunta) assert.equal(ejemplo.acciones.length, 0);
    else assert.equal(dictar(ejemplo.acciones).ok, true, JSON.stringify(ejemplo));
  }
});
