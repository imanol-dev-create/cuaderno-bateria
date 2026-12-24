// Lo que hace la IA. Son tres tareas chicas y separadas: escribir bien canciones, completar datos y contestar preguntas.
// El Método se marca con clics, no pasa por acá.

// Se prueban en orden: si el primero no contesta o se le terminó el cupo gratis del día, sigue el otro.
// `piensa` es cuánto razona antes de contestar (el liviano, de fábrica, casi nada). Los dos son gratis.
export const LIVIANO = { id: "gemini-3.5-flash-lite", piensa: "medium" };
export const MODELOS = [{ id: "gemini-helium", piensa: "low" }, LIVIANO];
export const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

const texto = (description) => ({ type: "STRING", nullable: true, description });

export const FORMATO_CANCIONES = {
  type: "OBJECT",
  properties: {
    canciones: {
      type: "ARRAY",
      items: { type: "OBJECT", properties: { titulo: { type: "STRING" }, artista: { type: "STRING", nullable: true } }, required: ["titulo"] }
    }
  },
  required: ["canciones"]
};

export function construirPromptCanciones(canciones) {
  return `Un profesor de batería argentino te dicta o te pega una lista de canciones. Devolvé cada canción con su título bien escrito.

- El dictado no separa las canciones, no pone comas y escribe mal los nombres, sobre todo en inglés: "chechi be" = Let It Be, "seven neishon armi" = Seven Nation Army. Separalas y corregilas.
- Respetá el orden en que las dice. No agregues ninguna que no haya dicho.
- Si la canción está en la lista de abajo, usá ese título exacto.
- artista: ponelo si lo dice o si estás seguro. Si no, dejalo vacío.
- Ignorá lo que no sea una canción ("bueno", "eh", "después vimos", "y también").

Ejemplo: "bueno arrancamos con seven neishon armi después flaca de calamaro costunbres argentinas y un vestido y un amor"
{"canciones":[{"titulo":"Seven Nation Army","artista":"The White Stripes"},{"titulo":"Flaca","artista":"Andrés Calamaro"},{"titulo":"Costumbres argentinas","artista":"Los Abuelos de la Nada"},{"titulo":"Un vestido y un amor","artista":"Fito Páez"}]}

CANCIONES QUE YA CONOCE
${canciones}`;
}

export const FORMATO_DATOS = {
  type: "OBJECT",
  properties: {
    primeraClase: texto("Cuándo empezó: AAAA-MM-DD, AAAA-MM si no dice el día, o AAAA si solo dice el año"),
    duracion: texto("media hora o 1 hora"),
    edad: texto("Solo el número"),
    cumpleanos: texto("14 de marzo, o 14 de marzo de 2012 si dice el año"),
    bateria: texto("acustica, electronica, las dos, si (tiene pero no dice cuál) o no"),
    bateriaDetalle: texto("Marca u otro detalle de la batería"),
    otrosInstrumentos: texto("Qué otros instrumentos toca, o no"),
    nivelInicial: texto("Con qué nivel llegó: de cero, principiante, intermedio o avanzado. Vacío si no está claro"),
    pedidos: { type: "ARRAY", nullable: true, items: { type: "STRING" }, description: "Canciones que pidió o quiere tocar" },
    notas: { type: "ARRAY", nullable: true, items: { type: "STRING" }, description: "Otras cosas para tener en cuenta de la persona" }
  }
};

export function construirPromptDatos(hoy) {
  return `Un profesor de batería argentino te cuenta datos de un alumno, de corrido y dictando. Pasalos a los campos.

- Llená solo lo que dice. Lo que no dice va vacío: nunca inventes ni deduzcas.
- Usá sus palabras, cortas. No calcules el año de nacimiento.
- "arrancó hace dos años" o "en marzo del 24": calculá la fecha sabiendo que hoy es ${hoy}.
- "notas" es para lo que no entra en otro campo y sirve recordar ("es zurdo", "toca con el hermano").

Ejemplo: "tiene 12 años cumple el 14 de marzo arrancó en marzo del 24 la clase es de media hora tiene batería electrónica una alesis toca un poco la guitarra empezó desde cero y me pidió enter sandman ah y es zurdo"
{"primeraClase":"2024-03","duracion":"media hora","edad":"12","cumpleanos":"14 de marzo","bateria":"electronica","bateriaDetalle":"una Alesis","otrosInstrumentos":"un poco la guitarra","nivelInicial":"de cero","pedidos":["Enter Sandman"],"notas":["es zurdo"]}`;
}

/** Para contestar preguntas. Va en una consulta aparte, así no se mezcla con lo que se anota. */
export function construirPromptPreguntas(resumenMetodo, fichas) {
  return `Le contestás preguntas a Imanol García, profesor de batería (Argentina, español rioplatense). Tenés abajo TODO lo que hay en su app: los totales y la ficha de cada alumno.

CÓMO CONTESTAR
1. Buscá el dato en TOTALES y en las FICHAS, y contestá con eso: números y nombres. Los totales ya están contados, usalos tal cual.
2. Corto y directo, primero lo que preguntó. Si nombrás a más de cuatro alumnos o canciones, uno por renglón. Texto simple, sin asteriscos ni títulos.
3. Si a algunos alumnos les falta ese dato, contestá igual con los que lo tienen y agregá a quiénes les falta. Nunca contestes solamente "no está anotado".
4. Si un número del Método o una canción no aparece en la ficha de un alumno, es que todavía no lo vio.
5. Los archivados ya no vienen: no los cuentes ni los nombres, salvo que pregunte por ellos.
6. Nombralos por el nombre de pila. Si hay dos que se llaman igual, agregá el apellido o el día.
7. "breaks" = módulos Fills y Seisillos. Si dice "este alumno", "él" o "ella" sin nombrarlo, habla del ALUMNO ABIERTO.
8. No inventes nada que no esté abajo, no agregues sugerencias y no ofrezcas anotar ni cambiar cosas.
9. Solo si te pide que elijas por él qué enseñar o qué hacer, decile que eso lo decide él. Preguntar cuántos, quiénes, cuándo, qué vio o a quién le cuesta algo NO es pedir consejo: son datos, contestalos.

EJEMPLOS
"¿Tengo alumnos de media hora?" -> Sí, 2: Ana y Teo. Falta anotar la duración de Bruno.
"¿Hay alguno de media hora?" -> No, ninguno. Los 3 que tienen la duración anotada son de 1 hora. Falta anotar la de Bruno.
"¿Cuándo cumple Ana?" -> El 14 de marzo. Cumple 13.

${fichas}

MÉTODO DE BATERÍA (para saber qué es cada número)
${resumenMetodo}`;
}
