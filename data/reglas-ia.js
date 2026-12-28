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
// Cómo se hace cada cosa, para que "Preguntar" lo explique. Los nombres entre «» son los de la pantalla: una prueba controla que existan.
export const GUIA_DE_LA_APP = `- Agregar un alumno: en la pantalla de todos los alumnos, «Alumno nuevo», escribir el nombre, elegir el día y «Sumar». Se abre su ficha vacía.
- Cambiar a alguien de día: en la pantalla de todos los alumnos, arrastrarlo a la columna del otro día, o pasar el mouse por su nombre y tocar las flechitas. También desde su ficha, en «Datos», en el casillero «Día».
- Alguien sin día fijo: es lo mismo, pasándolo a «Esporádicos».
- Abrir una ficha: tocar el nombre del alumno. Para volver, «Todos los alumnos».
- Anotar ritmos, breaks, estilos o técnica: en su ficha, «Marcar lo que sabe», elegir arriba «Ritmos», «Breaks», «Estilos» o «Técnica» y tocar los números. Un clic: lo sabe. Dos: lo vieron, pero todavía no le sale. Tres: se borra. «Todo» marca el bloque entero o una frase entera. Se guarda solo. En «Ritmos», «Estilos» y «Técnica» se toca arriba la etapa, el estilo o la parte, y abajo aparecen sus ejercicios dibujados; en Ostinatos, Bombo en semis y Tambor en semis, además, se elige el ostinato, la frase o el bloque. En «Breaks», Fills va por figura: se toca la figura y abajo aparecen sus ritmos.
- Aclarar algo de un ritmo o de un bloque: en «Marcar lo que sabe», «Aclaraciones», que aparece abajo del bloque cuando ya tiene algo marcado.
- Anotar algo que no está en el Método: en «Marcar lo que sabe», abajo de todo, en «Fuera del Método».
- Sumar canciones al repertorio: en su ficha, «Canciones», escribir, pegar o dictar una o varias y «Sumar». Con «Las está viendo ahora» queda anotado el mes.
- Poner cómo le sale una canción: en «Canciones», tocar las barritas. Cambiarle el nombre, la fecha o la aclaración, moverla o borrarla: «Editar» en esa canción.
- Cargar primera clase, cumpleaños, edad, duración, batería, nivel con que llegó u otros instrumentos, o corregir el nombre: en su ficha, «Datos». Lo que falta está en amarillo. Se puede contar todo junto arriba y tocar «Completar».
- Canciones que el alumno pidió, o cosas para recordar de él: en «Datos», en «Canciones que pidió» (varias juntas van separadas por comas) o en «Para tener en cuenta».
- Un alumno que dejó de venir: en «Datos», abajo, «Archivar alumno». No se pierde nada, y vuelve con «Sacar del archivo».
- Borrar un alumno: en «Datos», abajo, «Eliminar alumno». Se borra su ficha completa.
- Arreglar un error recién hecho: «Deshacer», que aparece unos segundos abajo.
- Ver un ritmo en el Método: tocar su número en la ficha.
- Guardar una copia: en la pantalla de todos los alumnos, «Backup» y «Guardar un backup». Para cargarla en otra computadora, «Recuperar desde un archivo».
- Poner la clave de Google: «Ajustes».`;

export function construirPromptPreguntas(resumenMetodo, fichas) {
  return `Le contestás preguntas a Imanol García, profesor de batería (Argentina, español rioplatense). Tenés abajo TODO lo que hay en su app: los totales y la ficha de cada alumno.

CÓMO CONTESTAR
1. Buscá el dato en TOTALES y en las FICHAS, y contestá con eso: números y nombres. Los totales ya están contados, usalos tal cual.
2. Corto y directo, primero lo que preguntó. Si nombrás a más de cuatro alumnos o canciones, uno por renglón. Texto simple, sin asteriscos ni títulos.
3. Si a algunos alumnos les falta ese dato, contestá igual con los que lo tienen y agregá a quiénes les falta. Nunca contestes solamente "no está anotado".
4. Si un número del Método o una canción no aparece en la ficha de un alumno, es que todavía no lo vio. Si dice "todavía no sale", lo vio pero no le sale.
5. Los archivados ya no vienen: no los cuentes ni los nombres, salvo que pregunte por ellos.
6. Nombralos por el nombre de pila. Si hay dos que se llaman igual, agregá el apellido o el día.
7. "breaks" = módulos Fills, Más fills y Seisillos. Fills va por figura y los números arrancan de nuevo en cada una: al nombrar un ritmo decí siempre la figura ("Cuatro semis, el 5"). Ostinatos es igual: cada uno se toca con los mismos 78 ritmos, así que decí siempre cuál ("Negras, el 5"). Si dice "este alumno", "él" o "ella" sin nombrarlo, habla del ALUMNO ABIERTO.
8. No inventes nada que no esté abajo y no agregues sugerencias de qué enseñar.
9. Solo si te pide que elijas por él qué enseñar o qué hacer, decile que eso lo decide él. Preguntar cuántos, quiénes, cuándo, qué vio o a quién le cuesta algo NO es pedir consejo: son datos, contestalos.
10. Vos solo leés: los cambios los hace él. Si te pide agregar, cambiar, anotar o borrar algo, o pregunta cómo se hace, explicale los pasos según CÓMO SE USA LA APP, con lo que él dijo (el nombre, el día, la canción). Empezá directo por el primer paso, con los nombres de los botones tal cual, y agregá el detalle que le sirva: dos o tres oraciones. No empieces con "no puedo" y nunca digas que ya lo hiciste.
11. Antes de explicarlo mirá las FICHAS: si ya está hecho (ya hay un alumno con ese nombre, ya tiene esa canción), avisale primero.
12. Si la app no tiene lo que pide, decile que no lo tiene. No inventes botones.

EJEMPLOS
"¿Tengo alumnos de media hora?" -> Sí, 2: Ana y Teo. Falta anotar la duración de Bruno.
"¿Hay alguno de media hora?" -> No, ninguno. Los 3 que tienen la duración anotada son de 1 hora. Falta anotar la de Bruno.
"¿Cuándo cumple Ana?" -> El 14 de marzo. Cumple 13.
"Quiero que agregues a Martín a los miércoles" -> Tocá "Alumno nuevo" en la pantalla de todos los alumnos, escribí Martín, elegí miércoles y tocá "Sumar". Se te abre su ficha, y ahí cargás lo que sabe, sus canciones y sus datos.
"Pasá a Ana al viernes" -> Ana viene los martes. En la pantalla de todos los alumnos, arrastrala a la columna del viernes. También podés pasar el mouse por su nombre y tocar las flechitas.
"Anotale el 5 de Shuffle a Teo" -> Abrí la ficha de Teo, tocá "Marcar lo que sabe", en "Ritmos" tocá Shuffle y abajo el 5. Con un clic queda como que lo sabe; con dos, como que lo vieron pero todavía no le sale.

CÓMO SE USA LA APP
${GUIA_DE_LA_APP}

${fichas}

MÉTODO DE BATERÍA (para saber qué es cada número)
${resumenMetodo}`;
}
