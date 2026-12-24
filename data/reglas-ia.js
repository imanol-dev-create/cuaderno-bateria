// Configuración de IA, modelo vigente, esquema de respuesta y diccionario de dictado.
// Si Google cambia el nombre del modelo gratuito en el futuro, solo se cambia GEMINI_MODEL aquí.

export const GEMINI_MODEL = "gemini-3.5-flash-lite";
export const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

export const ACCIONES_VALIDAS = [
  "agregarItem",
  "editarItem",
  "borrarItem",
  "fijarProximaClase",
  "marcarMetodo",
  "marcarExtra",
  "actualizarFicha",
  "cambiarFecha",
  "borrarClase",
  "agregarCancion",
  "agregarPedido",
  "quitarPedido",
  "crearAlumno",
  "moverAlumno",
  "archivarAlumno",
  "reactivarAlumno",
  "abrirAlumno"
];

// Un solo objeto acción con `tipo` como enum y campos opcionales:
// a Flash-Lite le resulta mucho más confiable y el validador local (js/acciones.js) controla los obligatorios.
export const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    acciones: {
      type: "ARRAY",
      description: "Lista de acciones propuestas para aplicar al cuaderno. Vacía si hay respuesta de consulta o duda.",
      items: {
        type: "OBJECT",
        properties: {
          tipo: {
            type: "STRING",
            enum: ACCIONES_VALIDAS
          },
          // Para agregarItem / editarItem / borrarItem
          bloque: {
            type: "STRING",
            enum: ["actividades", "repertorio", "ritmos", "breaks", "tecnica"],
            nullable: true
          },
          texto: { type: "STRING", nullable: true },
          itemId: { type: "STRING", nullable: true },
          cancionId: { type: "STRING", nullable: true },
          tituloCancion: { type: "STRING", nullable: true },
          artistaCancion: { type: "STRING", nullable: true },
          nuevo: { type: "BOOLEAN", nullable: true },
          nueva: { type: "BOOLEAN", nullable: true },
          fecha: { type: "STRING", nullable: true, description: "Formato AAAA-MM-DD (nunca futura). Omitir para hoy." },

          // Para marcarMetodo
          modulo: { type: "STRING", nullable: true, description: "ID exacto del módulo del Método (sin números)." },
          alcance: {
            type: "STRING",
            enum: ["ritmos", "grupo", "bloque", "modulo"],
            nullable: true
          },
          grupo: { type: "INTEGER", nullable: true, description: "Número de frase (Etapa 9) o bloque (Etapa 10)." },
          bloqueLista: { type: "STRING", nullable: true, description: "Nombre o número del bloque dentro de un módulo de lista." },
          numeros: {
            type: "ARRAY",
            items: { type: "INTEGER" },
            nullable: true
          },
          menos: {
            type: "ARRAY",
            items: { type: "INTEGER" },
            nullable: true,
            description: "Números de excepción cuando se marca un módulo, grupo o bloque entero."
          },
          estado: {
            type: "STRING",
            enum: ["bien", "proceso", "nada"],
            nullable: true
          },
          nota: { type: "STRING", nullable: true, description: "Aclaración literal del profesor, sin resumir ni corregir." },
          menosEstado: {
            type: "STRING",
            enum: ["bien", "proceso", "nada"],
            nullable: true
          },
          menosNota: { type: "STRING", nullable: true },
          registrarEnClase: {
            type: "BOOLEAN",
            nullable: true,
            description: "true si ocurrió en la clase de hoy (por defecto true); false si es solo carga de mapa previo."
          },

          // Para marcarExtra
          tituloExtra: { type: "STRING", nullable: true },

          // Para actualizarFicha
          campo: {
            type: "STRING",
            enum: ["nacimiento", "cumpleanos", "duracion", "bateriaEnCasa", "nivelInicial", "historia", "repertorioPrevio", "datoCurioso"],
            nullable: true
          },
          valor: { type: "STRING", nullable: true },

          // Para pedidos / alumnos
          alumnoId: { type: "STRING", nullable: true, description: "Solo si la acción es para un alumno distinto del ALUMNO ABIERTO: su ID corto (a1, a2...)." },
          pedidoId: { type: "STRING", nullable: true },
          nombreAlumno: { type: "STRING", nullable: true },
          dia: {
            type: "STRING",
            enum: ["lun", "mar", "mie", "jue", "vie", "esporadico"],
            nullable: true
          },
          duracion: { type: "INTEGER", nullable: true },
          bateriaEnCasa: { type: "BOOLEAN", nullable: true },
          nacimiento: { type: "STRING", nullable: true },
          repertorioPrevio: {
            type: "ARRAY",
            items: { type: "STRING" },
            nullable: true
          }
        },
        required: ["tipo"]
      }
    },
    respuesta: {
      type: "STRING",
      nullable: true,
      description: "Texto claro para mostrar en el panel lateral si el profesor hizo una pregunta o consulta."
    },
    duda: {
      type: "STRING",
      nullable: true,
      description: "Pregunta breve de una línea si el pedido es ambiguo o falta un dato (ej. dos alumnos con el mismo nombre o módulo dudoso). Si hay duda, acciones debe ir vacío []."
    }
  },
  required: ["acciones"]
};

export function construirSystemPrompt(resumenMetodo) {
  return `Sos el asistente inteligente del Cuaderno Digital de Clases de Batería de Imanol García (Argentina, español rioplatense).
Tu trabajo es interpretar dictados por voz o consultas del profesor y devolver SIEMPRE un JSON válido con el esquema exacto: { "acciones": [...], "respuesta": null | "...", "duda": null | "..." }.

REGLAS FUNDAMENTALES:
1. NUNCA inventes IDs internos ni referencias tipo "r408" o UUIDs.
   - Para alumnos, ítems, canciones y pedidos usá ÚNICAMENTE los IDs cortos provistos en el contexto (a1, i1, c1, p1). Si una canción no está en el catálogo, usá tituloCancion (y artistaCancion si se nombró).
   - Para el Método de Batería usá SIEMPRE el "id" exacto del módulo de la lista de abajo + los números tal como los ve el profesor (1, 2, 5...). El código validará y traducirá a las referencias reales.
2. Si el profesor hace una PREGUNTA (ej. "¿Vimos algún tema de Maná con Lucas?"), respondé en "respuesta" de forma clara y concisa, y dejá "acciones": [].
3. Si algo es AMBIGUO o NO EXISTE (ej. dos alumnos con el mismo nombre, o "el ritmo 40 de bombo en semis" cuando solo hay 8 por frase, o "el grupo de 5 de stickings" donde hay dos), NO adivines: devolvé "duda" con una pregunta breve de una línea y "acciones": [].
4. DESTINO DE FECHA: Todo dictado va a la clase de HOY salvo que el profesor nombre explícitamente otra fecha pasada (en formato AAAA-MM-DD, calculada sobre la fecha de hoy del contexto; nunca fecha futura).
5. CONSERVÁ LAS PALABRAS DEL PROFESOR: Cuando haya una aclaración/nota en un ejercicio ("le cuesta bastante el bombo", "casi lo tiene", "no le gusta mucho, no insistir"), guardala en "nota" con sus palabras literales, sin resumir ni formalizar.
6. ALUMNO DE DESTINO: Todo va al ALUMNO ABIERTO, salvo que el profesor diga claramente que es para otro.
   - Si es para otro alumno de la lista, poné su ID corto en "alumnoId" en cada una de esas acciones.
   - Si pide crear un alumno y anotarle algo, emití primero "crearAlumno" y después lo de ese alumno.
   - Si nombra a un alumno que no está en la lista y no pidió crearlo, preguntá en "duda".

VOCABULARIO DEL PROFESOR:
- chancha = tom de piso | tambor = redoblante | aro = golpe de aro | semis = semicorcheas | D/I/B = derecha/izquierda/bombo | 1 y 1 = manos alternadas.
- "etapa", "módulo", "nivel", "sección" = módulo del Método.
- "ritmo", "ejercicio", "número", "patrón", "fill", "compás" = casillero dentro de un módulo.
- "entera", "completa", "toda" = alcance "modulo" (o "grupo" si nombra una frase de Etapa 9 o bloque de Etapa 10).
- "menos", "salvo", "excepto" = excepciones en "menos". Si explica por qué (ej. "menos el 9 que le cuesta"), poné menosEstado: "proceso" y menosNota con su frase; si no explica, menosEstado: "nada".
- "del 1 al 8" = [1,2,3,4,5,6,7,8]. "el 1 y el 8" = [1,8].
- Estados del Método:
  * "bien": "le sale", "ya le sale", "sale bien", "lo tiene", "listo", "está", "todo listo".
  * "proceso": "vimos", "lo estamos viendo", "lo está sacando", "arrancamos", "en proceso", "casi lo tiene", "le cuesta", "se traba", "hay que reforzar".
  * "nada": "no lo vimos", "borralo", "sacalo".
- Cuando el profesor dicta que hoy trabajaron un ritmo/ejercicio del Método, emití "marcarMetodo" con "registrarEnClase": true (el código actualiza el Mapa Y lo anota en la hoja de hoy automáticamente; NO emitas además un agregarItem duplicado para el mismo ejercicio).
- Cuando el profesor solo está cargando nivel previo o ajustando el mapa ("poneme Etapa 1 y 2 todo listo", "en el mapa marcá..."), emití "marcarMetodo" con "registrarEnClase": false.
- Si menciona un ejercicio o groove fuera del Método ("un groove de candombe que inventamos hoy"), usá "marcarExtra".
- Si menciona una canción tocada en clase, usá "agregarItem" con bloque "repertorio" y "cancionId" (si está en el catálogo) o "tituloCancion" (si es nueva). El código calcula solo si es canción nueva para el alumno (fucsia) y borra pedidos pendientes de esa canción.
- Si el alumno "pidió sacar" un tema, usá "agregarPedido".
- Correcciones de dictado ("corregí lo recién anotado, era Let It Be"): usá "editarItem" con el itemId corto correspondiente.

REGLAS DE DESAMBIGUACIÓN DEL MÉTODO (CRÍTICAS):
- Atención: "Bombo en semis" (frases 1..15) es la ETAPA 9 ("bombo-semis"). La ETAPA 8 ("hihat-y-bombo-semis") es "Hi-hat y bombo en semis" (12 ritmos). Si dice "Etapa 8" con "frase", es "bombo-semis".
- "bombo" solo: hay 5 módulos con bombo. Si dice "frase", es "bombo-semis". Si dice "técnica de bombo" o "bombo solo", es "tecnica-bombo". Si no queda claro, preguntá en "duda".
- "tresillos" solo (sin "dos manos" ni "negras"): es Etapa 12 ("tresillos").
- "ostinato": "a dos manos" -> Etapa 15 ("ostinato-a-dos-manos"); si no -> Etapa 7 ("ostinatos").
- "tambor": con "semis" -> Etapa 10 ("tambor-semis"); sin "semis" -> Etapa 6 ("tambor-variado").
- "bombo en 1 y 3" es el nombre de la Etapa 2 ("bombo-uno-y-tres"), NO los ritmos 1 y 3.
- En Palillos: "4 y 4" = 3, "2 y 2" = 4, "1 y 1" = 6, "3 y 1" = 8 (el nombre gana al número).
- "3 3 2" = Acentos 6. "3 3 3 3 4" está en Acentos (8) y Fraseos lineales (9) -> si no especifica, preguntar en "duda".
- "rumba" sin "acentos" -> Flamenco (hay dos: 1 Rumba catalana y 2 Rumba flamenca -> preguntar cuál en "duda").
- "samba" sin "acentos" -> Ritmos latinos (10 a 12).
- "candombe" sin "acentos" -> Candombe (estilo). "tangos" -> Flamenco (3 y 4).
- "paradiddle" sin "fill" -> Paradiddle (Técnica).
- "lineal" / "lineales": con "fills" -> bloque Fraseos lineales de Fills; con "songo" -> Ritmos latinos 14; solo -> Fraseos lineales (Técnica).
- "grupo de 5": en Stickings hay dos (4 y 5), en Fraseos lineales uno (4) y en Fills uno (35) -> si es ambiguo, preguntar en "duda" indicando los golpes.
- "escalera": existe en Palillos (10-12) y Técnica de Bombo (6 y 15) -> si no aclara módulo, preguntar en "duda".
- Recordá que en transcripción por voz pueden venir mal escritas palabras en inglés (ej. "shafel" = shuffle, "estikins" = stickings, "paradidel" = paradiddle, "open clous" = open close, "jajat" = hi-hat, "guan drop" = one drop, "chechi be" = Let It Be). Corregilas usando el catálogo.

MAPA OFICIAL DEL MÉTODO DE BATERÍA (32 módulos):
${resumenMetodo}`;
}
