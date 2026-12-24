import test from "node:test";
import assert from "node:assert/strict";
import { completarAlumno, planificar } from "../js/ficha.js";
import { construirContexto, describirFichas } from "../js/ia.js";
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
    "Alumnos: 2 (1 fijos y 1 esporádicos)", "Jueves: 1 (Juana Pérez)", "Lunes: 0", "Esporádicos: 1 (Lucas Gómez)",
    "Tienen batería: 1 (Juana Pérez (jueves))", "Falta anotar si tienen batería: 1 (Lucas Gómez (esporádico))",
    "Clase de media hora (30 minutos): 1 (Juana Pérez (jueves))", "Falta anotar la duración de la clase: 1 (Lucas Gómez (esporádico))",
    "Etapa 13 · Shuffle: 1 (Juana Pérez (jueves))",
    "Con datos sin anotar: 2 (Juana Pérez (jueves) falta edad, otros instrumentos y nivel con que llegó, Lucas Gómez (esporádico) falta primera clase, duración, edad, cumpleaños, batería, otros instrumentos y nivel con que llegó)", "Archivados: 1 (Ana Ruiz (lunes))",
    "Flaca: 2 (Juana Pérez (jueves), Lucas Gómez (esporádico))", "ALUMNO ABIERTO: Juana Pérez (jueves)"
  ]) assert.ok(texto.split("\n").includes(linea), linea);
});

test("cada ficha dice qué vio, qué le falta y las aclaraciones", () => {
  for (const parte of [
    "1. Flaca, sale bien, mayo de 2024 (falta el final)", "Primera clase: marzo de 2024", "Batería en casa: Tiene batería electrónica", "Tienen batería electrónica: 1 (Juana Pérez (jueves))", "Tienen batería acústica: 0", "Duración de la clase: media hora (30 minutos)", "Duración de la clase: falta anotarlo", "Para tener en cuenta: Le encanta Nirvana",
    "Etapa 1 · Inicial: todo", "Etapa 2 · Bombo en 1 y 3: todo menos 9",
    "Etapa 13 · Shuffle: 1, 2, 5 (el 5 todavía no sale) (recién empezamos)", "Etapa 9 · Bombo en semis: Frase 3: todo", "Fuera del Método: Break de la murga"
  ]) assert.ok(texto.includes(parte), `${parte}\n\n${texto}`);
});

test("cumpleaños: empieza por el que viene, por mes y con los años que cumple", () => {
  const hoy = new Date();
  const enDias = (n) => new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + n);
  const lista = [["Ayer", -1], ["Hoy", 0], ["Pronto", 20], ["Lejos", 200]].map(([nombre, n]) => {
    const d = enDias(n);
    return completarAlumno({ id: nombre, nombre, dia: "lun", datos: { cumpleanos: `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear() - 10}` } });
  });
  const t = describirFichas({ estado: { alumnos: lista, marcas: [] }, alumnoActivoId: null });
  const linea = t.split("\n").find((l) => l.startsWith("Próximos cumpleaños"));
  assert.deepEqual(["Hoy", "Pronto", "Lejos", "Ayer"].map((n) => linea.indexOf(n)).toSorted((a, b) => a - b), ["Hoy", "Pronto", "Lejos", "Ayer"].map((n) => linea.indexOf(n)));
  assert.match(linea, /Hoy \(lunes\) el \d+ de [a-z]+, cumple 10/);
  assert.match(linea, /Ayer \(lunes\) el \d+ de [a-z]+, cumple 11/);
  assert.ok(texto.includes("Cumplen en marzo: 1 (Juana Pérez (jueves) el 14 de marzo)"));
});

test("los nombres van completos, para distinguir a dos que se llaman igual", () => {
  assert.match(construirContexto({ estado, alumnoActivoId: "j" }).texto, /ALUMNO ABIERTO: a1, Juana Pérez[^]*a2: Lucas Gómez \(esporádico\)/);
  assert.ok(texto.includes("## Lucas Gómez (esporádico)") && texto.includes("Cumpleaños: 14 de marzo"));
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

test("edades e instrumentos", () => {
  const anio = new Date().getFullYear() - 13;
  const a = completarAlumno({ id: "x", nombre: "Teo Paz", dia: "lun", datos: { cumpleanos: `1 de enero de ${anio}`, otrosInstrumentos: "Guitarra" } });
  const t = describirFichas({ estado: { alumnos: [a], marcas: [] }, alumnoActivoId: "x" });
  assert.ok(t.includes("Edades, del más chico al más grande: 1 (Teo Paz (lunes) 13 años)"));
  assert.ok(t.includes("Tocan otro instrumento: 1 (Teo Paz (lunes) Guitarra)"));
});
