import test from "node:test";
import assert from "node:assert/strict";
import { completarAlumno, planificar } from "../js/ficha.js";
import { describirFichas } from "../js/ia.js";

const alumnos = [
  completarAlumno({
    id: "j", nombre: "Juana Pérez", dia: "jue", orden: 0,
    datos: { primeraClase: "2024-03", bateria: "si", bateriaDetalle: "eléctrica", cumpleanos: "14 de marzo" },
    notas: [{ id: "n", texto: "algo privado" }],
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
    "Tienen batería: 1 (Juana (jueves))", "Sin anotar si tienen batería: 1 (Lucas (esporádico))", "Archivados: 1 (Ana (lunes))",
    "Flaca: 2 (Juana (jueves), Lucas (esporádico))", "ALUMNO ABIERTO: Juana (jueves)"
  ]) assert.ok(texto.split("\n").includes(linea), linea);
});

test("cada ficha dice qué vio, qué le falta y las aclaraciones", () => {
  for (const parte of [
    "1. Flaca, sale bien, mayo de 2024 (falta el final)", "Primera clase: marzo de 2024", "Batería en casa: si (eléctrica)", "Duración: no está anotado",
    "Etapa 1 · Inicial: todo", "Etapa 2 · Bombo en 1 y 3: todo menos 9",
    "Etapa 13 · Shuffle: 1, 2, 5 (el 5 todavía no sale) (recién empezamos)", "Etapa 9 · Bombo en semis: Frase 3: todo", "Fuera del Método: Break de la murga"
  ]) assert.ok(texto.includes(parte), `${parte}\n\n${texto}`);
});

test("al preguntar tampoco salen apellidos, cumpleaños ni notas", () => {
  for (const privado of ["Pérez", "Gómez", "Ruiz", "14 de marzo", "algo privado"]) assert.ok(!texto.includes(privado), privado);
});
