# Cuaderno Digital de Clases de Batería (Versión 1)

Cuaderno privado de seguimiento de clases de batería de **Imanol García**, diseñado para trabajar a costo **$0** en GitHub Pages (`HTML` + `CSS` + `JavaScript` puro modular, sin compilación ni servidor), con persistencia local en `IndexedDB`, copias de seguridad en `JSON` y dictado por voz procesado por **Gemini Flash-Lite**.

---

## Cómo publicarlo en GitHub Pages (en 3 minutos)

1. Creá un **repositorio nuevo** en tu cuenta de GitHub (por ejemplo `cuaderno-bateria`) sin tocar el repositorio del Método (`metodo-bateria`).
2. Subí todos los archivos de esta carpeta respetando la estructura (`index.html`, `css/`, `data/`, `js/`, `tests/`, `.gitignore`, `README.md`).
3. En GitHub entrá a **Settings → Pages**, elegí **Deploy from a branch**, rama `main` y carpeta `/ (root)`, y guardá.
4. En un minuto queda publicado en `https://imanol-dev-create.github.io/cuaderno-bateria/`.

> **Nota sobre uso local:** Al usar módulos nativos de JavaScript (`type="module"`), Chrome requiere abrir la app desde GitHub Pages o desde un servidor local (por ejemplo `Live Server` en VS Code o `npx serve .`), no con doble clic directo (`file://`).

---

## Cómo conectar tu clave gratuita de Gemini (sin tarjeta de crédito)

1. Entrá a [Google AI Studio](https://aistudio.google.com/apikey) con tu cuenta de Google (no cargues tarjeta ni actives facturación: así nunca puede cobrarte un peso).
2. Tocá **Create API key** y copiá la clave.
3. En tu Cuaderno, tocá el ícono de **Ajustes (`⚙`)** arriba a la derecha, pegá la clave y tocá **Probar conexión**.
4. La clave se guarda **únicamente en el `localStorage` de tu notebook** (`cuaderno_api_key`). Jamás se incluye en el código ni en los archivos de backup.

---

## Estructura del proyecto (para auditoría y mantenimiento)

```text
cuaderno-bateria/
├── index.html                  # Estructura HTML + logo SVG adaptado a fondo claro (#0B0E14)
├── css/
│   └── styles.css              # Diseño claro con relieve, fucsia exclusivo para canciones nuevas y contraste > 6:1
├── data/
│   ├── metodo-etapas.js        # JSON oficial del Método (8 categorías, 32 módulos, 675 referencias estables)
│   ├── catalogo-canciones.js   # Catálogo semilla con las 127 canciones limpias y autores confirmados
│   └── reglas-ia.js            # Constante GEMINI_MODEL, JSON Schema, diccionario y reglas de desambiguación
├── js/
│   ├── utils.js                # Fechas locales YYYY-MM-DD (sin UTC), DOM seguro (textContent), WebP sin espejar
│   ├── metodo-helper.js        # Motor puro del Método: resolución de refs, herencia en 3 niveles, regla `desde`, URLs
│   ├── storage.js              # IndexedDB (`cuaderno_bateria`), prefijo `cuaderno_` en localStorage, backups validados
│   ├── acciones.js             # Única vía de escritura (sin DOM, testeable en Node), validación todo-o-nada y Deshacer
│   ├── ia.js                   # Cliente Gemini Flash-Lite con IDs cortos, timeout 30s y reintento 500/503
│   ├── dictado.js              # Web Speech API continua en Chrome (confirmado/provisorio + guardia anti-bucle)
│   ├── ui-mapa.js              # Desplegable de Materia Prima (32 módulos, En proceso, edición táctil y Extras)
│   ├── ui-alumno.js            # Hoja de hoy / historial, fotos y desplegables de Repertorio y Ficha
│   └── app.js                  # Controlador principal, vista previa "Entendí esto → Confirmar" y panel lateral de chat
├── tests/
│   ├── acciones.test.mjs       # Pruebas automáticas ejecutables con `node --test`
│   └── datos-seguros.test.mjs  # Alumno correcto, "Sin ver", notas pendientes, Deshacer y backups
└── .gitignore                  # Bloquea `*.json` para que ningún backup se suba a GitHub
```

## Reglas para no perder ni mezclar datos

- **El alumno queda fijo al tocar Enviar.** Después de consultar a la IA se usa siempre ese (`origenId` en `js/app.js`), nunca el que esté abierto en ese momento. Solo cambia si el dictado crea, abre o nombra a otro, y la vista previa lo muestra.
- **Al confirmar se recalcula todo** con los datos de ese momento, para no pisar lo que haya cambiado con la vista previa abierta.
- **Todo lo que se escribe es todo o nada** (`aplicarCambiosAtomicos` en `js/storage.js`), incluida la nota pendiente que se está procesando.
- **"Sin ver" es una marca como las demás:** la más cercana al ejercicio manda (ítem, después frase o bloque, después módulo).
- **Lo que no pasa por Deshacer llama a `limpiarUndo()`**, para que un Deshacer viejo no lo pise.

## Convivencia con la app del Método en `imanol-dev-create.github.io`

- **IndexedDB propia:** `cuaderno_bateria` (el Método no usa IndexedDB).
- **`localStorage` aislado:** todas las claves llevan prefijo `cuaderno_` (`cuaderno_api_key`, `cuaderno_borrador`, `cuaderno_ultimo_backup`, `cuaderno_ocultar_notas`). El código nunca llama a `localStorage.clear()`.
- **Backups:** un archivo con un solo registro roto se rechaza entero. Antes de restaurar se descarga una copia de lo que hay, y si algo falla no cambia nada. El `.gitignore` no frena los archivos que se arrastran en la web de GitHub: nunca subir un `cuaderno-*.json`.
- **Sin claves ni datos personales en el repo:** el repositorio contiene solo el código, el mapa del Método y el catálogo semilla de canciones.
- **Pruebas unitarias:** correr `node --test` desde la carpeta del proyecto para verificar la lógica pura de `js/metodo-helper.js`, `js/acciones.js` y la validación de backups.
