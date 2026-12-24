// Pruebas de datos seguros (`node --test`): nada se pierde, nada va al alumno equivocado
// y "Sin ver" se respeta. Cada caso reproduce una falla encontrada en la auditoría de la Versión 1.

import test from "node:test";
import assert from "node:assert/strict";
import { aplicarPlan, deshacerUltimo, guardarMarcaDirecta, hayUndoDisponible, limpiarUndo, previsualizarLote } from "../js/acciones.js";
import { contarProgresoModulo, modulosById, obtenerEstadoEfectivo } from "../js/metodo-helper.js";
import { prepararEscrituras, validarBackupJSON } from "../js/storage.js";

const HOY = "2026-12-24";

const alumno = (id, nombre) => ({ id, nombre, dia: "jue", orden: 0, estado: "activo", ficha: { datosCuriosos: [], repertorioPrevio: [] } });
const clase = (id, alumnoId, fecha, items = [], extra = {}) => ({
  id, alumnoId, fecha, items, proximaClase: "", notasPendientes: [], fotoIds: [], ...extra
});
const marca = (ref, estado) => ({ key: `sofia::${ref}`, alumnoId: "sofia", ref, estado, nota: "", fecha: HOY });
const cancion = (id, titulo) => ({ id, titulo, artista: "", tituloNorm: titulo.toLowerCase(), alias: [] });

function crearBase(extra = {}) {
  const estado = {
    alumnos: [alumno("sofia", "Sofía"), alumno("lucas", "Lucas")],
    clases: [], marcas: [], canciones: [cancion("flaca", "Flaca")], pedidos: [], fotos: [],
    ...structuredClone(extra)
  };
  const claveDe = (store) => (store === "marcas" ? "key" : "id");
  return {
    estado: () => structuredClone(estado),
    // Igual que IndexedDB: una sola clase por alumno y fecha; si algo falla, no cambia nada
    aplicarCambiosAtomicos: async (ops) => {
      const copia = structuredClone(estado);
      const { borrar, guardar } = prepararEscrituras(ops, claveDe);
      for (const b of borrar) copia[b.store] = copia[b.store].filter((r) => r[claveDe(b.store)] !== b.key);
      for (const g of guardar) {
        if (g.store === "clases" && copia.clases.some((c) => c.alumnoId === g.value.alumnoId && c.fecha === g.value.fecha)) {
          throw new Error("ConstraintError");
        }
        copia[g.store].push(structuredClone(g.value));
      }
      Object.assign(estado, copia);
    }
  };
}

const previsualizar = (db, acciones, extra = {}) =>
  previsualizarLote(acciones, { estado: db.estado(), alumnoActivoId: "sofia", fechaHoy: HOY, ...extra });

async function dictar(db, acciones, extra) {
  const prev = previsualizar(db, acciones, extra);
  assert.equal(prev.ok, true, prev.error);
  return { plan: prev.plan, res: await aplicarPlan(prev.plan, db) };
}

const marcasDe = (db) => new Map(db.estado().marcas.filter((m) => m.alumnoId === "sofia").map((m) => [m.ref, m]));

// --- Alumno correcto ---

test("Crear un alumno y anotarle algo en el mismo dictado lo guarda en el alumno nuevo", async () => {
  const db = crearBase();
  const { plan } = await dictar(db, [
    { tipo: "crearAlumno", nombreAlumno: "Juan", dia: "lun" },
    { tipo: "marcarMetodo", modulo: "inicial", alcance: "modulo", estado: "bien" },
    { tipo: "actualizarFicha", campo: "datoCurioso", valor: "le gusta Queen" }
  ]);
  const st = db.estado();
  const juan = st.alumnos.find((a) => a.nombre === "Juan");
  assert.equal(st.clases[0].alumnoId, juan.id);
  assert.equal(st.marcas[0].alumnoId, juan.id);
  assert.equal(juan.ficha.datosCuriosos[0].texto, "le gusta Queen");
  assert.deepEqual(st.alumnos.find((a) => a.id === "sofia").ficha.datosCuriosos, []);
  assert.equal(plan.alumnoNombre, "Juan");
});

test("La IA puede nombrar al alumno recién creado o inventarle un código", async () => {
  for (const [codigo, referencia] of [[undefined, "Juan"], ["a3", "a3"]]) {
    const db = crearBase();
    await dictar(db, [
      { tipo: "crearAlumno", nombreAlumno: "Juan", dia: "lun", alumnoId: codigo },
      { tipo: "agregarItem", alumnoId: referencia, bloque: "actividades", texto: "lectura" }
    ]);
    const st = db.estado();
    assert.equal(st.clases[0].alumnoId, st.alumnos.find((a) => a.nombre === "Juan").id);
  }
});

test("Abrir a otro alumno y anotarle algo lo guarda en ese alumno", async () => {
  const db = crearBase();
  await dictar(db, [
    { tipo: "abrirAlumno", alumnoId: "lucas" },
    { tipo: "agregarItem", bloque: "actividades", texto: "lectura" }
  ]);
  assert.deepEqual(db.estado().clases.map((c) => c.alumnoId), ["lucas"]);
});

test("Si un dictado toca a dos alumnos, cada renglón dice de quién es", async () => {
  const db = crearBase();
  const { plan } = await dictar(db, [
    { tipo: "agregarItem", bloque: "actividades", texto: "lectura" },
    { tipo: "agregarItem", alumnoId: "lucas", bloque: "actividades", texto: "rudimentos" }
  ]);
  assert.deepEqual(plan.resumenHumano, ["Sofía · Actividad: lectura", "Lucas · Actividad: rudimentos"]);
  assert.equal(plan.alumnoNombre, "");
  const st = db.estado();
  assert.equal(st.clases.find((c) => c.alumnoId === "sofia").items[0].texto, "lectura");
  assert.equal(st.clases.find((c) => c.alumnoId === "lucas").items[0].texto, "rudimentos");
});

test("Un alumno que no existe frena todo en vez de anotarlo en el que está abierto", () => {
  const prev = previsualizar(crearBase(), [{ tipo: "agregarItem", alumnoId: "a99", bloque: "actividades", texto: "lectura" }]);
  assert.equal(prev.ok, false);
});

// --- "Sin ver" en los 3 niveles ---

test("Etapa 9 entera menos la frase 3: la frase 3 queda Sin ver", async () => {
  const db = crearBase();
  await dictar(db, [{ tipo: "marcarMetodo", modulo: "bombo-semis", alcance: "modulo", menos: [3], estado: "bien", registrarEnClase: false }]);
  const marcas = marcasDe(db);
  assert.equal(obtenerEstadoEfectivo("bombo-f3r1", marcas).estado, "nada");
  assert.equal(obtenerEstadoEfectivo("bombo-f4r1", marcas).estado, "bien");
  const prog = contarProgresoModulo(modulosById.get("bombo-semis"), marcas);
  assert.deepEqual([prog.bien, prog.nada, prog.todoBien], [112, 8, false]);
});

test("Limpiar una frase o sacar un ritmo de un módulo entero los deja Sin ver", async () => {
  const db = crearBase({ marcas: [marca("modulo-bombo-semis", "bien"), marca("modulo-bombo-uno-y-tres", "bien")] });
  await dictar(db, [
    { tipo: "marcarMetodo", modulo: "bombo-semis", alcance: "grupo", grupo: 3, estado: "nada", registrarEnClase: false },
    { tipo: "marcarMetodo", modulo: "bombo-uno-y-tres", alcance: "ritmos", numeros: [9], estado: "nada" }
  ]);
  const marcas = marcasDe(db);
  assert.equal(obtenerEstadoEfectivo("bombo-f3r1", marcas).estado, "nada");
  assert.equal(obtenerEstadoEfectivo("r9", marcas).estado, "nada");
  assert.equal(obtenerEstadoEfectivo("r1", marcas).estado, "bien");
});

test("Un ritmo marcado dentro de una frase Sin ver vale por sí mismo", async () => {
  const db = crearBase({ marcas: [marca("modulo-bombo-semis", "bien"), marca("bombo-f3", "nada")] });
  await dictar(db, [{ tipo: "marcarMetodo", modulo: "bombo-semis", alcance: "ritmos", grupo: 3, numeros: [2], estado: "bien" }]);
  assert.equal(obtenerEstadoEfectivo("bombo-f3r2", marcasDe(db)).estado, "bien");
  assert.equal(obtenerEstadoEfectivo("bombo-f3r1", marcasDe(db)).estado, "nada");
});

test("Bloque de lista menos un ejercicio, con el módulo entero bien", async () => {
  const db = crearBase({ marcas: [marca("modulo-fills", "bien")] });
  await dictar(db, [{ tipo: "marcarMetodo", modulo: "fills", alcance: "bloque", bloqueLista: "Desde el 3", menos: [6], estado: "bien", registrarEnClase: false }]);
  const fill6 = modulosById.get("fills").items.find((i) => i.n === 6).ref;
  assert.equal(obtenerEstadoEfectivo(fill6, marcasDe(db)).estado, "nada");
});

test("Sin ver no deja marcas de más cuando no hay nada que heredar", async () => {
  const db = crearBase({ marcas: [marca("r9", "proceso")] });
  await dictar(db, [{ tipo: "marcarMetodo", modulo: "bombo-uno-y-tres", alcance: "ritmos", numeros: [9], estado: "nada" }]);
  assert.equal(db.estado().marcas.length, 0);
});

// --- Nota pendiente ---

test("La nota pendiente se borra en la misma operación que guarda su contenido, y Deshacer la devuelve", async () => {
  const nota = { id: "n1", texto: "vimos lectura", motivo: "" };
  const db = crearBase({ clases: [clase("c1", "sofia", HOY, [], { notasPendientes: [nota] })] });
  const acciones = [{ tipo: "agregarItem", bloque: "actividades", texto: "lectura" }];

  const sinNota = previsualizar(db, acciones);
  assert.equal(sinNota.plan.ops[0].value.notasPendientes.length, 1);

  await dictar(db, acciones, { notaPendienteId: "n1" });
  assert.equal(db.estado().clases[0].items.length, 1);
  assert.equal(db.estado().clases[0].notasPendientes.length, 0);

  await deshacerUltimo(db);
  assert.equal(db.estado().clases[0].items.length, 0);
  assert.deepEqual(db.estado().clases[0].notasPendientes, [nota]);
});

// --- Deshacer ---

test("Deshacer funciona después de borrar una clase y anotar otra el mismo día", async () => {
  const db = crearBase({ clases: [clase("c1", "sofia", HOY, [{ id: "i1", bloque: "actividades", texto: "original" }])] });
  await dictar(db, [{ tipo: "borrarClase" }, { tipo: "agregarItem", bloque: "actividades", texto: "nueva" }]);
  assert.deepEqual(db.estado().clases[0].items.map((i) => i.texto), ["nueva"]);
  const res = await deshacerUltimo(db);
  assert.equal(res.ok, true);
  assert.deepEqual(db.estado().clases.map((c) => c.items.map((i) => i.texto)), [["original"]]);
});

test("Deshacer funciona después de mover la clase de hoy y anotar otra", async () => {
  const db = crearBase({ clases: [clase("c1", "sofia", HOY, [{ id: "i1", bloque: "actividades", texto: "original" }])] });
  await dictar(db, [{ tipo: "cambiarFecha", fecha: "2026-12-23" }, { tipo: "agregarItem", bloque: "actividades", texto: "nueva" }]);
  assert.equal(db.estado().clases.length, 2);
  await deshacerUltimo(db);
  assert.deepEqual(db.estado().clases.map((c) => [c.id, c.fecha]), [["c1", HOY]]);
});

test("Una acción sin cambios reales no ofrece Deshacer ni escribe", async () => {
  const db = crearBase({ marcas: [marca("r9", "bien")] });
  for (const accion of [
    { tipo: "agregarCancion", tituloCancion: "Flaca" },
    { tipo: "moverAlumno", dia: "jue" },
    { tipo: "marcarMetodo", modulo: "bombo-uno-y-tres", alcance: "ritmos", numeros: [9], estado: "bien", registrarEnClase: false }
  ]) {
    const { plan, res } = await dictar(db, [accion]);
    assert.equal(plan.ops.length, 0, accion.tipo);
    assert.equal(res.huboCambios, false, accion.tipo);
  }
  assert.equal((await dictar(db, [{ tipo: "moverAlumno", dia: "lun" }])).res.huboCambios, true);
});

test("Tocar en el Mapa el estado que ya tenía no cuenta como cambio", async () => {
  const db = crearBase({ marcas: [marca("r9", "bien")] });
  limpiarUndo();
  assert.equal(await guardarMarcaDirecta("sofia", "r9", "bien", "", null, db.estado(), db, HOY), false);
  assert.equal(hayUndoDisponible(), false);
  assert.equal(await guardarMarcaDirecta("sofia", "r9", "proceso", "", null, db.estado(), db, HOY), true);
  assert.equal(hayUndoDisponible(), true);
});

// --- Backups ---

const backupSano = (extra = {}) => ({
  formato: "cuaderno-bateria", schemaVersion: 1, exportadoEn: "2026-12-24T10:00:00-03:00",
  alumnos: [alumno("sofia", "Sofía")],
  clases: [clase("c1", "sofia", HOY)],
  marcas: [marca("r9", "bien")],
  canciones: [cancion("flaca", "Flaca")],
  pedidos: [{ id: "p1", cancion: "Persiana Americana", cancionNorm: "persiana americana", alumnoId: "sofia" }],
  fotos: [{ id: "f1", claseId: "c1", tipo: "image/webp", datos: "data:image/webp;base64,AAAA" }],
  config: {},
  ...extra
});
const validar = (extra, actual = crearBase().estado()) => validarBackupJSON(JSON.stringify(backupSano(extra)), actual);

test("Un backup sano se acepta", () => {
  assert.equal(validar({}).ok, true);
});

test("Un backup con un solo registro roto se rechaza entero", () => {
  const rotos = {
    "canción vacía": { canciones: [null] },
    "canción sin id": { canciones: [{ titulo: "Flaca" }] },
    "canción repetida": { canciones: [cancion("a", "Flaca"), cancion("b", "Flaca")] },
    "pedido sin id": { pedidos: [{ cancion: "x" }] },
    "alumno con id que no es texto": { alumnos: [{ ...alumno("x", "X"), id: { raro: 1 } }] },
    "alumno repetido": { alumnos: [alumno("x", "X"), alumno("x", "Y")] },
    "clase con fecha inválida": { clases: [clase("c1", "sofia", "24/12/2026")] },
    "clase con ítems rotos": { clases: [clase("c1", "sofia", HOY, [null])] },
    "dos clases del mismo día": { clases: [clase("c1", "sofia", HOY), clase("c2", "sofia", HOY)] },
    "marca con estado desconocido": { marcas: [marca("r9", "genial")] },
    "foto que no es una imagen": { fotos: [{ id: "f1", claseId: "c1", datos: "hola" }] },
    "marcas que no son una lista": { marcas: "no" }
  };
  for (const [nombre, extra] of Object.entries(rotos)) {
    const res = validar(extra);
    assert.equal(res.ok, false, nombre);
    assert.ok(res.error, nombre);
  }
});

test("Un backup sin alumnos no puede reemplazar un cuaderno con alumnos", () => {
  assert.equal(validar({ alumnos: [], clases: [], marcas: [], fotos: [] }).ok, false);
  const vacio = { alumnos: [], clases: [], marcas: [], canciones: [], pedidos: [], fotos: [] };
  assert.equal(validar({ alumnos: [], clases: [], marcas: [], fotos: [] }, vacio).ok, true);
});

test("Avisa si el backup tiene menos alumnos o clases que el cuaderno actual", () => {
  assert.deepEqual(validar({}).resumen.pierde, ["alumnos: de 2 a 1"]);
});
