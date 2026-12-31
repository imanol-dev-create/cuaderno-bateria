# Ficha de alumnos

La ficha de cada alumno de batería de **Imanol García**: de un vistazo, todo lo que ya sabe. Su repertorio en orden, los ritmos, breaks, estilos y técnica que vio del [Método](https://imanol-dev-create.github.io/metodo-bateria/), y sus datos.

No es un registro clase por clase (eso va en papel) y **nunca sugiere nada**: solo muestra lo que se anota y contesta preguntas sobre eso.

Está publicada en <https://imanol-dev-create.github.io/cuaderno-bateria/>. No cuesta nada: es una página sin servidor (HTML, CSS y JavaScript, sin compilar) y usa la clave gratis de Google para lo poco que necesita inteligencia: separar canciones dictadas, completar los datos contados de corrido y contestar preguntas.

## Cómo se usa

- **Marcar lo que sabe:** el Método completo para tildar, con los mismos bloques y números. Un clic: lo sabe. Dos: lo vimos, pero todavía no le sale. Tres: se borra. *Todo* marca un bloque o una frase entera. Se guarda solo. Cada botón muestra el dibujo, con los colores del Método. En Ritmos, Estilos y Técnica, arriba se elige la etapa, el estilo o la parte y abajo aparece esa sola (se abre la última donde el alumno tiene algo). Fills, Ostinatos, Bombo en semis y Tambor en semis tienen un paso más: se elige la figura, el ostinato, la frase o el bloque, y abajo salen sus ritmos.
- **Canciones:** escribir, pegar o dictar una o muchas. Corrige los nombres mal escritos; si son varias, las muestra para revisar antes de sumarlas. La última que vieron va arriba, con el 1; se guardan en el orden en que las vieron (`deLaUltimaALaPrimera`, en `js/ficha.js`).
- **Datos:** lo que todavía no se sabe de un alumno está en amarillo, con la pregunta para hacerle. Las fechas llevan solo números y saltan solas del día al mes y al año; duración, batería y nivel son botones. Con *Enter* se pasa a lo próximo que falta, o se cuenta todo junto arriba y se completan solos.
- **Preguntar:** «panorama de Pablo» (con su ficha abierta, es un clic) da lo más importante por bloques, con los colores de la ficha. «¿Qué quedó sin cerrar de los alumnos de hoy?» repasa el día entero. También «¿quiénes tocan Flaca?», «¿cuántos alumnos tengo los jueves?», «¿cómo paso a un alumno a otro día?». No guarda nada: si se le pide un cambio, explica cómo hacerlo.
- **Ver en grande:** tocar el título de una columna.
- **Los números** abren ese ejercicio en el Método. Con borde punteado: todavía no sale.
- **Cambiar a alguien de día**, o pasarlo a esporádico: en *Todos los alumnos*, arrastrarlo o tocar las flechitas.
- **Cumpleaños:** si un alumno cumple esa semana, lo dice abajo de su nombre en *Todos los alumnos*.
- **Backup:** las fichas viven solo en ese navegador. El backup es un archivo con todo; acepta también los de la versión anterior.
- **Como un programa más:** en Edge, menú `···`, *Más herramientas*, *Aplicaciones*, *Instalar este sitio como una aplicación*. Son las mismas fichas que en el navegador.

La clave se consigue en [Google AI Studio](https://aistudio.google.com/apikey) (sin tarjeta) y se pega en *Ajustes*.

## Qué hay en cada archivo

| Archivo | Qué hace |
| --- | --- |
| `index.html` | La página, el logo y la lista de archivos que se refrescan al abrir |
| `manifest.webmanifest`, `iconos/` | El nombre y el ícono con que queda instalada. Si cambia el ícono, archivos con otro nombre y subir el `?2` en `index.html`: si no, se instala con el viejo |
| `css/styles.css` | Todo lo visual. Un color por bloque: repertorio rosado, breaks amarillo |
| `data/reglas-ia.js` | Modelos de Google y las instrucciones de las tres tareas de la IA |
| `data/metodo-etapas.js` | Los 34 módulos y 764 ejercicios del Método |
| `data/figuras.js`, `data/figuras-ritmos.js`, `data/figuras-estilos.js`, `data/figuras-tecnica.js` | El dibujo de cada ejercicio, golpe por golpe, copiado del Método |
| `data/catalogo-canciones.js` | Canciones conocidas, para escribir bien los títulos |
| `js/ficha.js` | Qué es una ficha y cómo cambia: marcas del Método, canciones y datos |
| `js/metodo-helper.js` | Qué números vio un alumno y en qué columna van |
| `js/figura.js` | Hace los dibujos |
| `js/storage.js` | Guardado en el navegador y backups |
| `js/ia.js`, `js/dictado.js` | Conexión con Gemini y micrófono |
| `js/app.js` | Arranque, navegación, guardar y deshacer |
| `js/ui-*.js` | Las pantallas |
| `tests/` | Pruebas: `node --test` |

## Reglas para no romper nada

- **Archivo nuevo en `css/`, `data/` o `js/`: sumarlo a `ARCHIVOS` en `index.html`.** GitHub Pages guarda cada archivo 10 minutos; si se mezclan versiones, la app no abre. Hay una prueba que lo controla.
- **Todo cambio pasa por `app.cambiar`**: de a uno por vez, todo o nada, y con Deshacer.
- **El Método se marca con clics y no pasa por la IA.** Hubo un chat general que anotaba todo y se sacó: entendía mal los bloques y los números.
- **Cuando cambia el Método** (avisa Imanol) se compara con `data/metodo-etapas.js` y se actualiza ese archivo. Lo marcado va por el ID del Método (`r44`), no por el lugar:
  - *Cambió el orden:* se cambia `n`. Lo marcado sigue.
  - *Ejercicio nuevo:* va con `desde`: la fecha y la hora en que se publica acá (`"2026-12-31T01:39"`, hora de Argentina). No aparece como sabido aunque el bloque estuviera entero: un "Todo" anterior no lo cubre, aunque sea de ese mismo día. También va su dibujo, en el `data/figuras…` que le toca (una prueba avisa si falta).
  - *Cambió un golpe:* se cambia en su dibujo.
  - *Ejercicio borrado:* no se saca de la lista, se le pone `baja` y la fecha. Las fichas que lo tenían muestran "Ya no está en el Método", con un botón para sacarlo.
  - *Pasó a otro bloque:* quien tenía el bloque viejo con "Todo" pierde esa marca. Hay que pasarla, y subir `DB_VERSION` y `SCHEMA_VERSION` (`js/storage.js`) para que se haga una sola vez, también con los backups viejos. Ejemplo: `separarFills` (`js/ficha.js`), de cuando Fills dejó de ser una lista de 46.
  - *Bombo en semis y Tambor en semis:* ahí el ID sale del lugar (`bombo-f5r3` es frase 5, ritmo 3). Si cambia el orden, hay que mudar las marcas.
- **Los nombres y los números son los del Método**, aunque allá se repitan ("2 tiempos · en el tambor" está en casi todas las figuras): lo que los distingue es el dibujo. Solo cambian tres títulos de Seisillos (`TITULOS` en `js/ui-marcar.js`), porque sin el compás dibujado no se entendían.
- **Ostinatos:** en `data/metodo-etapas.js` está solo la lista de los 7 y la de los 78 ritmos que comparten; `js/metodo-helper.js` los despliega al abrir (`desplegarOstinatos`). El ID es el del Método: `sil3-r67`. Los dibujos tampoco están escritos: se arman con el platillo de uno y el resto del otro (`golpesDe`, en `js/figura.js`).
- **Bombo (Técnica):** seis módulos que cuentan desde el 1, como en el Método. El 5 y el 6 van `aparte`: no cuentan para "hasta dónde llegó" (`ultimoGrupo`, en `js/metodo-helper.js`).
- **Flam:** en los dibujos, `flam: "f..."` marca los golpes que llevan la notita tachada (`dibujoDeFlam`, en `js/figura.js`).
- **Links del creador del Método:** pegados en *Fuera del Método* quedan enteros en `link`, con su nombre y un botón *Abrir* (`leerLinkDelMetodo`, en `js/metodo-helper.js`). Sirven los dos formatos (`#crear-…` y `#crear-v2-…`) y cualquier otro link del Método.
- **"Sin ver" es una marca como las demás:** manda la más cercana al ejercicio (número, después frase, después módulo).
- **Si cambia un botón o una pantalla, hay que cambiar `GUIA_DE_LA_APP`** (`data/reglas-ia.js`): es lo que *Preguntar* sabe de cómo se usa la app. Una prueba avisa si nombra un botón que ya no existe.
- **Dos modelos, los dos gratis** (`MODELOS` en `data/reglas-ia.js`): se prueba primero el más inteligente y, si no contesta o se quedó sin cupo (unas 20 consultas por día; el liviano, unas 500), sigue solo con el liviano, con las mismas reglas. Si Google les cambia el nombre, se cambia ahí.
- **Cómo contesta *Preguntar* lo definió Imanol** (`construirPromptPreguntas`): por bloques, las últimas 3 canciones primero, sin hablar de tiempos, sin nombrar lo que nunca vio y sin sugerir nada. No cambiarlo sin preguntarle.
- **Lo que se puede calcular no se le deja a la IA:** los totales, las últimas canciones y hasta dónde llegó van resueltos (`describirFichas` y `describirPanorama`, en `js/ia.js`). Ella ordena e interpreta las aclaraciones.
- **A la IA le llegan solo las fichas que hacen falta** cuando se sabe de quién habla la pregunta (`deQuienes`, en `js/ui-preguntas.js`): el panorama de uno, los botones de su ficha y los alumnos de hoy. En las demás preguntas van todas.
- **Las canciones conocidas se corrigen sin IA** (`identificarCancion`): compara contra el catálogo y los repertorios, y aguanta errores de letras. A Google va solo lo que no se reconoce. Sin clave o sin internet, igual se pueden sumar.
- **Donde hay pocas respuestas posibles, botones** (`OPCIONES` en `js/ficha.js`), y las fechas con `campoDeFecha` (`js/ui-fecha.js`), nunca texto libre: lo que no se entiende se guarda mal y nadie se entera.
- **Edad y cumpleaños son un solo dato** (`ponerEdad` y `ponerCumpleanos` en `js/ficha.js`): con el día y la edad sale el año, y la edad se calcula siempre a la fecha de hoy.
- **Qué va a Google:** con canciones y datos, lo escrito o dictado y la lista de canciones conocidas. Al preguntar, todo lo que dicen las fichas (`describirFichas`). Imanol decidió que se puede mandar todo.
- **Nada personal en este repositorio, que es público.** `.gitignore` frena los `.json`, pero no si se arrastran en la web de GitHub: nunca subir un backup.
- **Convive con el Método en la misma dirección:** base propia (`cuaderno_bateria`), claves con prefijo `cuaderno_` y nunca `localStorage.clear()`.
- **Lo dictado se muestra siempre como texto** (`el()` en `js/utils.js`), nunca como HTML.
- Las listas viejas de la versión 1 (`clases`, `canciones`, `pedidos`, `fotos`) quedan en la base sin usarse.
- La tipografía es Archivo, con licencia abierta (`fonts/OFL.txt`).
