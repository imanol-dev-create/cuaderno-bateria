import test from "node:test";
import assert from "node:assert/strict";
import { completarAlumno, planificar } from "../js/ficha.js";
import { completarMarcas, describirFichas } from "../js/ia.js";
import { leerCumpleanos, minutosDe } from "../js/utils.js";

const alumnos = [
  completarAlumno({
    id: "j", nombre: "Juana Pérez", dia: "jue", orden: 0,
    datos: { primeraClase: "2024-03", duracion: "30 min", bateria: "si", bateriaDetalle: "eléctrica", cumpleanos: "14 de marzo" },
    notas: [{ id: "n", texto: "Le encanta Nirvana" }],
    repertorio: [{ id: "1", titulo: "Flaca", nivel: 3, fecha: "2024-05", nota: "falta el final" }]
  }),
  completarAlumno({ id: "l", nombre: "Lucas Gómez", dia: "esporadico", orden: 0, repertorio: [{ id: "2", titulo: "Flaca" }, { id: "3", titulo: "Creep" }] }),
  completarAlumno({ id: "a", nombre: "Ana Ruiz", dia: "lun", orden: 0, archivado: true, repertorio: [{ id: "4", titulo: "Flaca" }] })
];
const { plan } = planificar([
  { tipo: "metodo", modulo: "inicial", alcance: "modulo" },
  { tipo: "metodo", modulo: "bombo-uno-y-tres", alcance: "modulo", menos: [9] },
  { tipo: "metodo", modulo: "shuffle", numeros: [1, 2], notaModulo: "recién empezamos" },
  { tipo: "metodo", modulo: "shuffle", numeros: [5], estado: "proceso" },
  { tipo: "metodo", modulo: "bombo-semis", alcance: "grupo", grupo: 3 },
  { tipo: "extra", titulo: "Break de la murga", bloque: "breaks" }
], { estado: { alumnos, marcas: [] }, alumnoActivoId: "j" });
const estado = {
  alumnos: alumnos.map((a) => plan.ops.find((o) => o.store === "alumnos" && o.value.id === a.id)?.value || a),
  marcas: plan.ops.filter((o) => o.store === "marcas").map((o) => o.value)
};
const texto = describirFichas({ estado, alumnoActivoId: "j" });

test("los totales van contados y sin archivados", () => {
  for (const linea of [
    "Alumnos: 2 (1 fijos y 1 esporádicos)", "Jueves: 1 (Juana)", "Lunes: 0", "Esporádicos: 1 (Lucas)",
    "Tienen batería: 1 (Juana (jueves))", "Falta anotar si tienen batería: 1 (Lucas (esporádico))",
    "Clase de media hora (30 minutos): 1 (Juana (jueves))", "Falta anotar la duración de la clase: 1 (Lucas (esporádico))",
    "Etapa 13 · Shuffle: 1 (Juana (jueves))",
    "Con datos sin anotar: 2 (Juana (jueves) falta edad, otros instrumentos y nivel con que llegó, Lucas (esporádico) falta primera clase, duración, edad, cumpleaños, batería, otros instrumentos y nivel con que llegó)", "Archivados: 1 (Ana (lunes))",
    "Flaca: 2 (Juana (jueves), Lucas (esporádico))", "ALUMNO ABIERTO: Juana (jueves)"
  ]) assert.ok(texto.split("\n").includes(linea), linea);
});

test("cada ficha dice qué vio, qué le falta y las aclaraciones", () => {
  for (const parte of [
    "1. Flaca, sale bien, mayo de 2024 (falta el final)", "Primera clase: marzo de 2024", "Batería en casa: sí (eléctrica)", "Duración de la clase: media hora (30 minutos)", "Duración de la clase: falta anotarlo", "Para tener en cuenta: Le encanta Nirvana",
    "Etapa 1 · Inicial: todo", "Etapa 2 · Bombo en 1 y 3: todo menos 9",
    "Etapa 13 · Shuffle: 1, 2, 5 (el 5 todavía no sale) (recién empezamos)", "Etapa 9 · Bombo en semis: Frase 3: todo", "Fuera del Método: Break de la murga"
  ]) assert.ok(texto.includes(parte), `${parte}\n\n${texto}`);
});

test("los apellidos y los cumpleaños no salen: va una marca", () => {
  for (const privado of ["Pérez", "Gómez", "Ruiz", "14 de marzo"]) assert.ok(!texto.includes(privado), privado);
  assert.ok(texto.includes("Nombre completo: {nombre:a1} · Edad: falta anotarlo · Cumpleaños: {cumple:a1}"));
  assert.ok(texto.includes("Nombre completo: {nombre:a2} · Edad: falta anotarlo · Cumpleaños: falta anotarlo"));
});

test("las marcas se completan con el dato", () => {
  assert.equal(completarMarcas("Juana cumple el {cumple:a1}.", estado.alumnos), "Juana cumple el 14 de marzo.");
  assert.equal(completarMarcas("Es {{nombre:a2}} y `{nombre: 1}`", estado.alumnos), "Es Lucas Gómez y Juana Pérez");
  assert.equal(completarMarcas("{cumples:3}", estado.alumnos), "Juana Pérez: 14 de marzo\nFalta anotar el de Lucas Gómez.");
  assert.equal(completarMarcas("{cumples:5}", estado.alumnos), "No hay ninguno anotado en mayo.\nFalta anotar el de Lucas Gómez.");
  assert.equal(completarMarcas("{cumple:a99}", estado.alumnos), "(no lo encontré)");
});

test("la lista de cumpleaños empieza por el que viene", () => {
  const hoy = new Date();
  const enDias = (n) => new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + n);
  const texto = (d) => `${d.getDate()}/${d.getMonth() + 1}`;
  const lista = [["Ayer", -1], ["Hoy", 0], ["Pronto", 20], ["Lejos", 200]].map(([nombre, n]) =>
    completarAlumno({ id: nombre, nombre, dia: "lun", datos: { cumpleanos: texto(enDias(n)) } }));
  assert.deepEqual(completarMarcas("{cumples}", lista).split("\n").map((l) => l.split(":")[0]), ["Hoy", "Pronto", "Lejos", "Ayer"]);
});

test("duraciones y cumpleaños escritos de cualquier forma", () => {
  const duraciones = {
    "media hora": 30, "Media hora": 30, "1/2 hora": 30, "30 minutos": 30, "30": 30, "45 min": 45, "1 hora": 60, "una hora": 60, "1h": 60, "1 hs": 60,
    "60 minutos": 60, "hora y media": 90, "1 hora y media": 90, "1,5 horas": 90, "1 hora 15": 75, "depende": null, "": null
  };
  for (const [entra, sale] of Object.entries(duraciones)) assert.equal(minutosDe(entra), sale, entra);
  const fechas = {
    "14 de marzo": [14, 3, null], "14/3": [14, 3, null], "14/03/2012": [14, 3, 2012], "14/3/12": [14, 3, 2012], "2012-03-14": [14, 3, 2012], "14 mar": [14, 3, null],
    "5 de setiembre": [5, 9, null], "14 de marzo de 2012": [14, 3, 2012], "14 de marzo del 2012": [14, 3, 2012], "14 de marzo del 85": [14, 3, 1985], "14 de marzo 2012": [14, 3, 2012],
    "1ro de mayo": [1, 5, null], "Primero de mayo de 1990": [1, 5, 1990], "14/03 · 2012-03-14": [14, 3, 2012], "14 de marzo de 2999": [14, 3, null],
    "marzo": null, "no sé": null, "": null
  };
  for (const [entra, sale] of Object.entries(fechas)) assert.deepEqual(leerCumpleanos(entra), sale && { dia: sale[0], mes: sale[1], anio: sale[2] }, entra);
});

test("al preguntar va la edad, pero no la fecha de nacimiento", () => {
  const anio = new Date().getFullYear() - 13;
  const a = completarAlumno({ id: "x", nombre: "Teo Paz", dia: "lun", datos: { cumpleanos: `1 de enero de ${anio}`, otrosInstrumentos: "Guitarra" } });
  const t = describirFichas({ estado: { alumnos: [a], marcas: [] }, alumnoActivoId: "x" });
  assert.ok(t.includes("Edades, del más chico al más grande: 1 (Teo (lunes) 13 años)"));
  assert.ok(t.includes("Tocan otro instrumento: 1 (Teo (lunes) Guitarra)"));
  assert.ok(!t.includes(String(anio)) && !t.includes("enero de"));
});
