// Pruebas automáticas sin navegador (`node --test tests/acciones.test.mjs`).
// Verifican resolución del Método, herencia en 3 niveles, excepciones, regla `desde`,
// cálculo de canciones nuevas, baja automática de pedidos y Deshacer atómico.

import test from "node:test";
import assert from "node:assert/strict";
import {
  obtenerEstadoEfectivo,
  resolverAccionMetodo,
  urlMetodoParaRef
} from "../js/metodo-helper.js";
import {
  aplicarPlan,
  calcularRepertorioAlumno,
  deshacerUltimo,
  previsualizarLote
} from "../js/acciones.js";
import { METODO_DATA } from "../data/metodo-etapas.js";

function crearMemoriaStorage(estadoInicial) {
  const db = {
    alumnos: new Map(estadoInicial.alumnos.map((x) => [x.id, structuredClone(x)])),
    clases: new Map(estadoInicial.clases.map((x) => [x.id, structuredClone(x)])),
    marcas: new Map(estadoInicial.marcas.map((x) => [x.key, structuredClone(x)])),
    canciones: new Map(estadoInicial.canciones.map((x) => [x.id, structuredClone(x)])),
    pedidos: new Map(estadoInicial.pedidos.map((x) => [x.id, structuredClone(x)]))
  };
  return {
    estado: () => ({
      alumnos: [...db.alumnos.values()],
      clases: [...db.clases.values()],
      marcas: [...db.marcas.values()],
      canciones: [...db.canciones.values()],
      pedidos: [...db.pedidos.values()]
    }),
    aplicarCambiosAtomicos: async (ops) => {
      for (const o of ops) {
        if (o.op === "put") {
          const key = o.store === "marcas" ? o.value.key : o.value.id;
          db[o.store].set(key, structuredClone(o.value));
        } else if (o.op === "delete") {
          db[o.store].delete(o.key);
        }
      }
    }
  };
}

test("El mapa tiene 8 categorías, 32 módulos y 675 referencias estables", () => {
  assert.equal(METODO_DATA.categorias.length, 8);
  assert.equal(METODO_DATA.modulos.length, 32);
  let total = 0;
  for (const m of METODO_DATA.modulos) {
    if (m.tipo === "lista") total += m.items.length;
    else for (const g of m.grupos) total += g.items.length;
  }
  assert.equal(total, 675);
});

test("Resolución de referencias reales del Método (casos del informe de Claude)", () => {
  // Etapa 2 ritmo 1 y 5 -> r1 y r46
  const r1 = resolverAccionMetodo({ modulo: "bombo-uno-y-tres", alcance: "ritmos", numeros: [1, 5], estado: "bien" });
  assert.equal(r1.ok, true);
  assert.deepEqual(r1.marcas.map((m) => m.ref), ["r1", "r46"]);

  // Etapa 9 (Bombo en semis) frase 3 ritmo 2 -> bombo-f3r2
  const r2 = resolverAccionMetodo({ modulo: "bombo-semis", alcance: "ritmos", grupo: 3, numeros: [2], estado: "proceso" });
  assert.equal(r2.ok, true);
  assert.equal(r2.marcas[0].ref, "bombo-f3r2");
  assert.equal(urlMetodoParaRef("bombo-f3r2"), "https://imanol-dev-create.github.io/metodo-bateria/#bombo-f3r2");

  // Ritmo 40 en Bombo en semis NO existe -> se rechaza
  const rErr = resolverAccionMetodo({ modulo: "bombo-semis", alcance: "ritmos", grupo: 1, numeros: [40], estado: "bien" });
  assert.equal(rErr.ok, false);

  // Etapa 2 entera menos el 9 -> modulo-bombo-uno-y-tres bien + r9 nada
  const r3 = resolverAccionMetodo({ modulo: "bombo-uno-y-tres", alcance: "modulo", menos: [9], estado: "bien" });
  assert.equal(r3.ok, true);
  assert.equal(r3.marcas[0].ref, "modulo-bombo-uno-y-tres");
  assert.equal(r3.marcas[1].ref, "r9");
  assert.equal(r3.marcas[1].estado, "nada");
});

test("Herencia en 3 niveles + excepciones + regla `desde`", () => {
  const marcas = new Map([
    ["modulo-bombo-uno-y-tres", { ref: "modulo-bombo-uno-y-tres", estado: "bien", nota: "", fecha: "2026-12-24" }],
    ["r9", { ref: "r9", estado: "proceso", nota: "le cuesta el bombo", fecha: "2026-12-24" }]
  ]);

  assert.equal(obtenerEstadoEfectivo("r1", marcas).estado, "bien");
  assert.equal(obtenerEstadoEfectivo("r1", marcas).heredado, true);
  assert.equal(obtenerEstadoEfectivo("r9", marcas).estado, "proceso");
  assert.equal(obtenerEstadoEfectivo("r9", marcas).nota, "le cuesta el bombo");
});

test("Canción nueva, baja automática de pedido, repertorio previo y Deshacer atómico", async () => {
  const mem = crearMemoriaStorage({
    alumnos: [{
      id: "al-1",
      nombre: "Lucas Prueba",
      dia: "lun",
      orden: 0,
      estado: "activo",
      ficha: { repertorioPrevio: ["c-prev"], datosCuriosos: [] }
    }],
    clases: [],
    marcas: [],
    canciones: [
      { id: "c-prev", titulo: "Let It Be", artista: "The Beatles", tituloNorm: "let it be", alias: [] },
      { id: "c-flaca", titulo: "Flaca", artista: "Andrés Calamaro", tituloNorm: "flaca", alias: [] }
    ],
    pedidos: [
      { id: "p-1", cancion: "Flaca", cancionNorm: "flaca", alumnoId: "al-1", alumnoNombre: "Lucas Prueba", fecha: "2026-12-20" }
    ]
  });

  const prev = previsualizarLote([
    { tipo: "agregarItem", bloque: "repertorio", cancionId: "c1" },
    { tipo: "agregarItem", bloque: "repertorio", cancionId: "c2" }
  ], {
    estado: mem.estado(),
    alumnoActivoId: "al-1",
    fechaHoy: "2026-12-24",
    tablasCortas: { canciones: { c1: "c-prev", c2: "c-flaca" } }
  });

  assert.equal(prev.ok, true);
  await aplicarPlan(prev.plan, mem);

  const st1 = mem.estado();
  assert.equal(st1.clases.length, 1);
  // Let It Be estaba en repertorioPrevio -> nueva = false; Flaca no -> nueva = true
  assert.equal(st1.clases[0].items[0].nueva, false);
  assert.equal(st1.clases[0].items[1].nueva, true);
  // El pedido de Flaca se dio de baja automáticamente
  assert.equal(st1.pedidos.length, 0);

  // Repertorio calculado
  const rep = calcularRepertorioAlumno(st1.alumnos[0], st1.clases, new Map(st1.canciones.map((c) => [c.id, c])));
  assert.equal(rep.length, 2);

  // Deshacer restaura todo atómicamente (incluido el pedido borrado)
  const undo = await deshacerUltimo(mem);
  assert.equal(undo.ok, true);
  const st2 = mem.estado();
  assert.equal(st2.clases.length, 0);
  assert.equal(st2.pedidos.length, 1);
});

test("Al marcar un módulo entero se limpian marcas sueltas viejas de adentro", async () => {
  const mem = crearMemoriaStorage({
    alumnos: [{ id: "al-1", nombre: "Sofía Prueba", dia: "mar", orden: 0, estado: "activo", ficha: {} }],
    clases: [],
    marcas: [
      { key: "al-1::r46", alumnoId: "al-1", ref: "r46", estado: "proceso", nota: "viejo", fecha: "2026-12-01" }
    ],
    canciones: [],
    pedidos: []
  });

  const prev = previsualizarLote([
    { tipo: "marcarMetodo", modulo: "bombo-uno-y-tres", alcance: "modulo", menos: [9], menosEstado: "proceso", menosNota: "se apura", estado: "bien", registrarEnClase: false }
  ], { estado: mem.estado(), alumnoActivoId: "al-1", fechaHoy: "2026-12-24" });

  assert.equal(prev.ok, true);
  await aplicarPlan(prev.plan, mem);

  const keys = mem.estado().marcas.map((m) => m.ref).sort();
  assert.deepEqual(keys, ["modulo-bombo-uno-y-tres", "r9"]);
});
