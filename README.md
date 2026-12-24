# Ficha de alumnos

La ficha de cada alumno de batería de **Imanol García**: de un vistazo, todo lo que ya sabe. Su repertorio en orden, los ritmos, breaks, estilos y técnica que vio del [Método](https://imanol-dev-create.github.io/metodo-bateria/), y sus datos.

No es un registro clase por clase (eso va en papel) y **nunca sugiere nada**: solo muestra lo que se le cuenta y contesta preguntas sobre eso.

Está publicada en <https://imanol-dev-create.github.io/cuaderno-bateria/>. No cuesta nada: es una página sin servidor (HTML, CSS y JavaScript, sin compilar) y usa la clave gratis de Google para entender lo que se dicta.

## Cómo se usa

- **Dictar:** abrir un alumno, tocar *Dictar*, hablar y tocar *Listo*. Muestra lo que entendió y recién guarda al tocar *Guardar*. También se puede escribir.
- **Preguntar** en la misma barra: «¿quiénes tocan Flaca?», «¿cuántos alumnos tengo los jueves?». No guarda nada.
- **Datos:** lo que todavía no se sabe de un alumno está en amarillo, con la pregunta para hacerle. Con *Enter* se pasa a la siguiente.
- **Corregir a mano:** tocar el título de una columna la abre en grande, y ahí está *Editar*.
- **Los números** abren ese ejercicio en el Método. Con borde punteado: todavía no sale.
- **Cambiar a alguien de día**, o pasarlo a esporádico: en *Todos los alumnos*, arrastrarlo o tocar las flechitas.
- **Backup:** las fichas viven solo en ese navegador. El backup es un archivo con todo; acepta también los de la versión anterior.

La clave se consigue en [Google AI Studio](https://aistudio.google.com/apikey) (sin tarjeta) y se pega en *Ajustes*.

## Qué hay en cada archivo

| Archivo | Qué hace |
| --- | --- |
| `index.html` | La página, el logo y la lista de archivos que se refrescan al abrir |
| `css/styles.css` | Todo lo visual. Un color por bloque: repertorio rosado, breaks amarillo |
| `data/reglas-ia.js` | Modelos de Google, qué puede anotar la IA y cómo habla Imanol |
| `data/metodo-etapas.js` | Los 32 módulos y 675 ejercicios del Método |
| `data/catalogo-canciones.js` | Canciones conocidas, para escribir bien los títulos |
| `js/ficha.js` | Qué es una ficha y cómo cambia. Valida todo lo dictado |
| `js/metodo-helper.js` | Qué números vio un alumno y en qué columna van |
| `js/storage.js` | Guardado en el navegador y backups |
| `js/ia.js`, `js/dictado.js` | Conexión con Gemini y micrófono |
| `js/app.js` | Arranque, navegación, guardar y deshacer |
| `js/ui-*.js` | Las pantallas |
| `tests/` | Pruebas: `node --test` |

## Reglas para no romper nada

- **Archivo nuevo en `css/`, `data/` o `js/`: sumarlo a `ARCHIVOS` en `index.html`.** GitHub Pages guarda cada archivo 10 minutos; si se mezclan versiones, la app no abre. Hay una prueba que lo controla.
- **Todo cambio pasa por `app.cambiar`**: de a uno por vez, todo o nada, y con Deshacer.
- **El alumno queda fijo al mandar lo dictado.** Se guarda en ese, aunque después se abra otro. Al guardar se calcula de nuevo sobre los datos de ese momento.
- **"Sin ver" es una marca como las demás:** manda la más cercana al ejercicio (número, después frase, después módulo).
- **Dos modelos, los dos gratis:** para anotar se prueba primero el más inteligente y, si no contesta o se quedó sin cupo, sigue solo con el liviano (`MODELOS_PARA_ANOTAR`). Si Google les cambia el nombre, se cambia ahí.
- **Si la IA nombra un módulo sin decir qué parte, manda lo que se dictó** (`dicho` en `planificar`): si dijo "completo" o "todo", es entero. Solo se pregunta si de verdad no se sabe.
- **Anotar y contestar son dos consultas separadas** (`interpretar` y `responder` en `js/ia.js`). La primera solo avisa que es una pregunta; así, lo que se cambie para contestar no afecta lo que se anota.
- **Edad y cumpleaños son un solo dato** (`ponerEdad` y `ponerCumpleanos` en `js/ficha.js`): con el día y la edad sale el año, y la edad se calcula siempre a la fecha de hoy.
- **Qué va a Google:** al anotar, lo dictado, los nombres y días de los alumnos y las canciones del abierto (`construirContexto`). Al preguntar, todo lo que dicen las fichas (`describirFichas`). Imanol decidió que se puede mandar todo.
- **Nada personal en este repositorio, que es público.** `.gitignore` frena los `.json`, pero no si se arrastran en la web de GitHub: nunca subir un backup.
- **Convive con el Método en la misma dirección:** base propia (`cuaderno_bateria`), claves con prefijo `cuaderno_` y nunca `localStorage.clear()`.
- **Lo dictado se muestra siempre como texto** (`el()` en `js/utils.js`), nunca como HTML.
- Las listas viejas de la versión 1 (`clases`, `canciones`, `pedidos`, `fotos`) quedan en la base sin usarse.
- La tipografía es Archivo, con licencia abierta (`fonts/OFL.txt`).
