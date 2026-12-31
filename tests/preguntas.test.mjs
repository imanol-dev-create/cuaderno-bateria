import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { construirPromptPreguntas, GUIA_DE_LA_APP } from "../data/reglas-ia.js";
import { completarAlumno, crearExtra, marcarMetodo, prepararCambio } from "../js/ficha.js";
import { describirFichas } from "../js/ia.js";
import { diaDeHoy, leerCumpleanos, minutosDe } from "../js/utils.js";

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
alumnos[0].aclaraciones.shuffle = "recién empezamos";
let estado = { alumnos, marcas: [{ ...crearExtra("j", "Break de la murga", "breaks") }] };
for (const pedido of [
  { modulo: "inicial", alcance: "modulo" }, { modulo: "bombo-uno-y-tres", alcance: "modulo" }, { modulo: "bombo-uno-y-tres", numeros: [9], estado: "nada" },
  { modulo: "shuffle", numeros: [1, 2] }, { modulo: "shuffle", numeros: [5], estado: "proceso" }, { modulo: "bombo-semis", alcance: "grupo", grupo: 3 }
]) {
  const { ops } = prepararCambio(marcarMetodo(estado, "j", { alcance: "ritmos", estado: "bien", ...pedido }), estado);
  const quedan = estado.marcas.filter((m) => !ops.some((o) => (o.key || o.value.key) === m.key));
  estado = { alumnos, marcas: [...quedan, ...ops.filter((o) => o.op === "put").map((o) => o.value)] };
}
const texto = describirFichas({ estado, alumnoActivoId: "j" });

test("los totales van contados y sin archivados", () => {
  for (const linea of [
    "Alumnos: 2 (1 fijos y 1 esporádicos)", "Jueves: 1 (Juana Pérez)", "Lunes: 0", "Esporádicos: 1 (Lucas Gómez)",
    "Tienen batería: 1 (Juana Pérez (jueves))", "Falta anotar si tienen batería: 1 (Lucas Gómez (esporádico))",
    "Clase de media hora (30 minutos): 1 (Juana Pérez (jueves))", "Falta anotar la duración de la clase: 1 (Lucas Gómez (esporádico))",
    "Etapa 13 · Shuffle: 1 (Juana Pérez (jueves))",
    "Con datos sin anotar: 2 (Juana Pérez (jueves) falta edad, nivel con que llegó y otros instrumentos, Lucas Gómez (esporádico) falta primera clase, cumpleaños, edad, duración, batería, nivel con que llegó y otros instrumentos)", "Archivados: 1 (Ana Ruiz (lunes))",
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

test("lo que explica de la app nombra botones que existen", () => {
  const carpeta = new URL("../js/", import.meta.url);
  const codigo = readdirSync(carpeta).map((archivo) => readFileSync(new URL(archivo, carpeta), "utf8")).join("\n");
  const nombres = new Set([...GUIA_DE_LA_APP.matchAll(/«([^»]+)»/g)].map((m) => m[1]));
  assert.ok(nombres.size > 20);
  for (const nombre of nombres) assert.ok(codigo.includes(`"${nombre}`) || codigo.includes(`\`${nombre}`), `No hay nada que se llame «${nombre}»`);
  const instrucciones = construirPromptPreguntas("METODO", "FICHAS");
  for (const parte of [GUIA_DE_LA_APP, "METODO", "FICHAS"]) assert.ok(instrucciones.includes(parte));
});

test("el panorama ya va resuelto: últimas canciones, hasta dónde llegó y qué hay que reforzar", () => {
  const cancion = (titulo, nivel = 0, nota = "") => ({ id: titulo, titulo, nivel, nota, fecha: "2024-05" });
  const a = completarAlumno({
    id: "p", nombre: "Pía", dia: "lun",
    repertorio: [cancion("Cerrada", 4), cancion("Vieja", 1), cancion("Con pero", 3, "falta el final"), cancion("Sin nivel"), cancion("Antepenúltima", 3), cancion("Penúltima", 2, "le cuesta"), cancion("Última")]
  });
  let e = { alumnos: [a], marcas: [{ ...crearExtra("p", "Break de la murga", "breaks") }] };
  for (const pedido of [
    { modulo: "inicial", alcance: "modulo" }, { modulo: "bombo-uno-y-tres", numeros: [9], estado: "proceso" }, { modulo: "bombo-semis", alcance: "grupo", grupo: 3 },
    { modulo: "fills", alcance: "grupo", grupo: 3 }, { modulo: "palillos", numeros: [1, 2] }
  ]) e = { ...e, marcas: [...e.marcas, ...marcarMetodo(e, "p", { alcance: "ritmos", estado: "bien", ...pedido }).map((o) => o.value)] };
  const t = describirFichas({ estado: e, alumnoActivoId: null });
  for (const linea of [
    "- Repertorio, las últimas (1 es la última que vieron): 1. Última (no dice cómo sale) / 2. Penúltima (hay que reforzar; le cuesta) / 3. Antepenúltima (sale bien)",
    "- Repertorio, anteriores que pueden estar sin cerrar: Con pero (sale bien; falta el final) / Vieja (recién empieza)",
    "- Ritmos: llegó hasta Etapa 9 · Bombo en semis, Frase 3. hay que reforzar: Etapa 2 · Bombo en 1 y 3, el 9",
    "- Breaks: llegó hasta Fills, figura 3, Cuatro semis. fuera del Método: Break de la murga. hay que reforzar: nada, salen todos",
    "- Técnica, bombo: nada todavía"
  ]) assert.ok(t.split("\n").includes(linea), `${linea}\n\n${t.slice(t.indexOf("PANORAMA"))}`);
  assert.match(t, /- Técnica, palillos: llegó hasta Palillos, el 2 \(/);
  assert.ok(!t.includes("- Estilos:"), "Estilos va solo si vio alguno");
});

test("los alumnos de hoy van en orden y sin archivados", () => {
  const lista = [["Segundo", 1], ["Primero", 0], ["Archivado", 2]].map(([nombre, orden]) =>
    completarAlumno({ id: nombre, nombre, dia: diaDeHoy(), orden, archivado: nombre === "Archivado" }));
  assert.ok(describirFichas({ estado: { alumnos: lista, marcas: [] }, alumnoActivoId: null }).split("\n").includes("ALUMNOS DE HOY, en orden: 2 (Primero, Segundo)"));
});

test("la última canción va primera, y se puede mandar la ficha de uno solo", () => {
  assert.ok(texto.includes("Repertorio, 2 canciones (1 es la última que vieron): 1. Creep; 2. Flaca"), texto);
  const solo = describirFichas({ estado, alumnoActivoId: null, soloDe: [alumnos[1]] });
  assert.ok(solo.includes("## Lucas Gómez") && !solo.includes("## Juana") && !solo.includes("TOTALES"), solo);
});

test("Bombo va por módulos, y los que van aparte no son hasta dónde llegó", () => {
  const a = completarAlumno({ id: "b", nombre: "Bea", dia: "lun" });
  const marcar = (e, pedido) => ({ ...e, marcas: marcarMetodo(e, "b", { modulo: "tecnica-bombo", alcance: "ritmos", estado: "bien", ...pedido }).map((o) => o.value) });
  const soloAparte = marcar({ alumnos: [a], marcas: [] }, { grupo: 6, numeros: [1] });
  assert.match(describirFichas({ estado: soloAparte, alumnoActivoId: null }), /- Técnica, bombo: llegó hasta Bombo, módulo 6, En la «y», el 1 \(En la «y»\)/);
  const t = describirFichas({ estado: marcar(marcar(soloAparte, { alcance: "grupo", grupo: 1 }), { grupo: 2, numeros: [2, 3], estado: "proceso" }), alumnoActivoId: null });
  assert.match(t, /- Técnica, bombo: llegó hasta Bombo, módulo 2, De a dos, tres y cuatro, el 3 \(Tres seguidos · con descanso\)\. hay que reforzar: Bombo, módulo 2, De a dos, tres y cuatro, el 2 /);
  assert.match(t, /Bombo: módulo 1, Negras y corcheas: todo \/ módulo 2, De a dos, tres y cuatro: 2, 3 .+ \/ módulo 6, En la «y»: 1/);
});
