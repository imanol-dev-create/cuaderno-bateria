import test from "node:test";
import assert from "node:assert/strict";
import { validarBackup } from "../js/storage.js";
import { completarAlumno, crearMarca } from "../js/ficha.js";

const juana = completarAlumno({ id: "juana", nombre: "Juana", dia: "jue", repertorio: [{ id: "1", titulo: "Flaca" }] });
const marca = crearMarca("juana", "modulo-inicial", "bien");
const backup = (extra = {}) => JSON.stringify({ formato: "cuaderno-bateria", schemaVersion: 3, exportadoEn: "2026-12-24T10:00:00-03:00", alumnos: [juana], marcas: [marca], ...extra });
const vacio = { alumnos: [], marcas: [] };
const conDatos = { alumnos: [juana], marcas: [] };

test("un backup sano se acepta", () => {
  const res = validarBackup(backup(), conDatos);
  assert.equal(res.ok, true);
  assert.deepEqual(res.datos, { alumnos: [JSON.parse(JSON.stringify(juana))], marcas: [marca] });
});

test("un backup de la versión 1 se convierte", () => {
  const v1 = {
    formato: "cuaderno-bateria", schemaVersion: 1,
    alumnos: [{ id: "a", nombre: "Lucas", dia: "vie", orden: 0, estado: "activo", ficha: { repertorioPrevio: ["s"] } }],
    clases: [], canciones: [{ id: "s", titulo: "Flaca" }], pedidos: []
  };
  const res = validarBackup(JSON.stringify(v1), conDatos);
  assert.equal(res.ok, true);
  assert.equal(res.datos.alumnos[0].repertorio[0].titulo, "Flaca");
});

test("un backup de cuando Fills era una lista de 46 se pasa al orden nuevo", () => {
  const conFills = [marca, crearMarca("juana", "modulo-fills", "bien")];
  const refs = (schemaVersion) => validarBackup(backup({ schemaVersion, marcas: conFills }), conDatos).datos.marcas.map((m) => m.ref);
  assert.equal(refs(2).length, 47);
  assert.ok(!refs(2).includes("modulo-fills") && refs(2).includes("r1129"));
  assert.deepEqual(refs(3), ["modulo-inicial", "modulo-fills"]); // El de hoy no se toca
});

test("los archivos rotos se rechazan con una explicación", () => {
  const casos = {
    "cortado": backup().slice(0, 90),
    "de otra app": JSON.stringify({ formato: "metodo", schemaVersion: 1 }),
    "de una versión futura": backup({ schemaVersion: 9 }),
    "sin versión": backup({ schemaVersion: undefined }),
    "sin alumnos": backup({ alumnos: undefined }),
    "alumno sin nombre": backup({ alumnos: [{ id: "x" }] }),
    "alumno repetido": backup({ alumnos: [juana, juana] }),
    "canción rota": backup({ alumnos: [{ ...juana, repertorio: [{ id: "1" }] }] }),
    "repertorio que no es lista": backup({ alumnos: [{ ...juana, repertorio: "Flaca" }] }),
    "marca rota": backup({ marcas: [{ ...marca, estado: "cualquiera" }] }),
    "v1 rota": backup({ schemaVersion: 1, clases: [null] }),
    "null": "null"
  };
  for (const [nombre, texto] of Object.entries(casos)) {
    const res = validarBackup(texto, conDatos);
    assert.equal(res.ok, false, nombre);
    assert.ok(res.error.length > 10, nombre);
  }
});

test("un backup vacío no puede borrar lo que hay", () => {
  assert.equal(validarBackup(backup({ alumnos: [], marcas: [] }), conDatos).ok, false);
  assert.equal(validarBackup(backup({ alumnos: [], marcas: [] }), vacio).ok, true);
});
