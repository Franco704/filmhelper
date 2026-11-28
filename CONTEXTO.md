# FilmHelper — contexto para retomar

_Última actualización: 2026-11-28_

## Qué es
App web (PWA, mobile-first, funciona sin conexión) para la preproducción y el rodaje de un largometraje entre amigos. UI en español rioplatense. Solo planes gratuitos, sin IA paga.

**Stack:** TypeScript + React 18 + Vite 6, `vite-plugin-pwa`, Dexie (IndexedDB) como base local, Supabase (auth + Postgres) para sincronizar y trabajar en equipo. Tests con Vitest.

**Módulos pedidos (lista completa):** editor de guion con formato automático, guion a dos columnas, desglose (rayado), casting, locaciones en mapa, mood boards por departamento, armado de planos 3D, capas de dibujo 2D, animatic, plan de rodaje (stripboard), hojas de llamado, exportar a PDF/Excel, compartir con el equipo.

## Estado actual

### Hecho y probado
- **Proyectos**: crear, renombrar y borrar (solo el dueño). Roles: dueño, editor y lectura.
- **Sincronización** (`src/sync.ts`): primero se guarda local; cada 15 s, al volver la conexión o al volver a la pestaña sube lo marcado como sucio y baja lo que cambió desde el cursor. Nunca pisa cambios locales sin subir.
- **Invitaciones**: el dueño comparte el enlace `#/unirse/<código>` y quien entra queda como editor (RPC `join_project`).
- **Bloqueo de escena**: se pide al abrir la escena y se renueva cada 2 min; en el servidor vence a los 5 min (RPCs `lock_scene` y `unlock_scene`). Sin conexión se edita igual.
- **Editor de guion** (`src/SceneEditor.tsx`):
  - Enter crea el bloque siguiente según `NEXT_TYPE`; Tab y Shift+Tab rotan el tipo; Backspace al inicio une el bloque con el anterior.
  - En el celular, una barra de tipos abajo reemplaza a Tab.
  - Autodetecta encabezados (`int.`/`ext.`), transiciones y acotaciones que empiezan con `(`.
  - Guarda en cada tecla.
  - Si quedan varios encabezados en una escena, al salir se separa en escenas nuevas.
- **Importar** `.fountain` o `.fdx` (Final Draft) y **exportar** `.fountain` (`src/screenplay.ts`, con tests).
- **Importar PDF** (`src/pdfScript.ts`, con tests; prueba real en `e2e/pdf.mjs`): lee el PDF con pdf.js (build *legacy* para Safari, se descarga solo al importar). El tipo de cada renglón sale de su sangría respecto del margen de la acción (diálogo +30 pt, personaje +120, transición +250 o alineada a la derecha). Saca portada, números de página y de escena, `(MORE)`, `CONTINUED:` y une el diálogo partido con `(CONT'D)`. Si el PDF no tiene sangrías (Word), arma texto plano y usa las reglas de Fountain. Un PDF escaneado (sin texto) avisa; no hay OCR. No entiende diálogo doble (dos columnas).
- **Imprimir / PDF** (`src/PrintScript.tsx`): formato estándar con Courier 12, portada y números de escena. El PDF se genera con «Guardar como PDF» del navegador.
- **Desglose (rayado)** (`src/breakdown.ts`, `src/Breakdown.tsx`, con tests):
  - Pestaña Desglose: escenas con una tira de colores por elemento y, por categoría, cada elemento con las escenas donde aparece.
  - `#/p/:id/d/:sceneId`: el guion en papel resaltado con el código de colores estándar (vestuario en círculo, maquillaje con asterisco). Se selecciona texto y se toca la categoría; también se puede agregar a mano algo que no está escrito.
  - Los personajes con diálogo entran solos al reparto. Un nombre marcado se resalta en todas sus apariciones dentro de la escena (sin importar mayúsculas, palabra entera).
  - Se guarda en `scenes.elements` (jsonb). Usa el mismo bloqueo de escena que el editor (`useSceneLock`), porque los dos suben la fila entera.
- **Plan de rodaje (stripboard)** (`src/stripboard.ts`, `src/Stripboard.tsx`, con tests):
  - Pestaña Plan de rodaje: jornadas con fecha; cada escena es una tira con el color estándar (INT día blanco, EXT día amarillo, INT noche azul, EXT noche verde), largo en octavos de página y números de reparto. Cada jornada cierra con una tira negra con el total.
  - Se mueve con ↑ ↓ dentro de la jornada y con un selector de jornada (sirve igual en el celular y con teclado). Lo que no está en ninguna jornada queda en Sin programar.
  - Los octavos son una estimación por caracteres (`eighths`). El número de reparto 1 es quien está en más escenas.
  - Se guarda en la tabla `boards` (una fila por proyecto, `id` = id del proyecto), aparte de las escenas para no chocar con el bloqueo del editor. El plan entero gana el último que guarda.
- **Hojas de llamado** (`src/CallSheet.tsx`, ruta `#/p/:id/llamado/:dayId`, enlace en la tira negra de cada jornada):
  - Horario general grande, lugar de encuentro, escenas del día con páginas y reparto, reparto con horario individual, «Qué hace falta» (todo el desglose del día menos el reparto) y notas.
  - Los datos van en la jornada del plan (`call`, `place`, `notes`, `castCalls` en `ShootDay`): no hizo falta cambiar la base.
  - Se imprime como el guion; al imprimir, los horarios salen como texto (un llamado vacío no imprime «--:--»).
- **Exportar a Excel** (`src/xlsx.ts`, `workbook()` en `src/stripboard.ts`, con tests): botón en Desglose y en Plan de rodaje. Un `.xlsx` real con tres hojas (Plan de rodaje, Desglose, Reparto), escrito sin dependencias (zip sin comprimir). Verificado abriéndolo con openpyxl y LibreOffice; falta probar en Excel de Microsoft.
- **Guion a dos columnas** (`TwoColumnScript` en `src/PrintScript.tsx`, `twoColumns()` en `src/screenplay.ts`, ruta `#/p/:id/dos-columnas`): imagen | sonido fila por fila; se imprime.
- **Tabla genérica `items`** (`id`, `project_id`, `kind`, `data` jsonb): casting (`candidate`), locaciones (`location`), mood boards (`mood`) y planos (`shot`). Un solo camino de sync (`liveItems`, `saveItem`, `deleteItem` en `src/db.ts`); se sube de a 20 por el tamaño de las fotos.
- **Fotos** (`src/images.ts`): se achican en el dispositivo a JPEG de hasta 1024 px y van como data URL dentro del item. Funcionan sin conexión.
- **Casting** (`src/Casting.tsx`): los papeles salen del reparto (mismos números que el plan). Candidatos con foto, contacto (toca para llamar o mandar mail), notas y estado (propuesto, callback, elegido, descartado). El elegido aparece en la hoja de llamado.
- **Locaciones** (`src/Locations.tsx`, helpers sin mapa en `src/places.ts`): mapa Leaflet + OpenStreetMap (se carga solo en esa pestaña). Cada locación tiene fotos, dirección, contacto y notas; se ubica buscando la dirección (Nominatim, un pedido por toque) o tocando el mapa. Cada decorado del guion se asigna a una locación; la hoja de llamado muestra nombre y dirección.
- **Mood boards** (`src/MoodBoard.tsx`): por departamento (General, Fotografía, Arte, Vestuario, Maquillaje, Sonido). Fotos (varias a la vez), colores, notas y enlaces, en un muro de columnas.
- **Planos** (`src/Shots.tsx`, `src/shots.ts` con tests): lista de planos por escena (1A, 1B…) con tamaño, movimiento, duración y descripción.
  - **Armado 3D** (`src/Blocking3D.tsx`, three.js, se carga solo al abrirlo): planta vista desde arriba para arrastrar personas, cajas, paredes, autos y la cámara; visor con lente en mm (sensor Super 35), altura, paneo y tilt. Un plano nuevo guarda su vista inicial como cuadro.
  - **Dibujo por capas** (`src/Draw.tsx`): lápiz (sigue la presión del lápiz óptico), goma, 6 colores, 3 grosores, deshacer (20 pasos), capas con visibilidad y opacidad, el 3D como fondo opcional.
  - El cuadro final (3D + capas, `frame`) se recompone al guardar (`composeFrame`).
- **Animatic** (`src/Animatic.tsx`, ruta `#/p/:id/animatic`): reproduce los planos en orden con su duración; línea de tiempo proporcional, espacio para pausar, flechas para saltar. Exporta video `.webm` con MediaRecorder (graba en tiempo real).
- **Deploy**: GitHub Pages (`.github/workflows/deploy.yml`) y un keepalive diario para que Supabase no pause el proyecto.

Al cierre de la sesión pasaban `npm test`, `npm run build` y un smoke test con Playwright: crear proyecto, escribir escena, separar escenas y generar el PDF.

### Pendiente
Todos los módulos pedidos están hechos. Lo que sigue son los huecos de abajo y probar con Supabase real y en teléfonos.

### Huecos chicos conocidos
- No hay lista de miembros ni forma de cambiar roles desde la UI (quien se une queda como editor).
- El desglose y el plan de rodaje no se imprimen todavía. El plan no se puede arrastrar con el dedo (solo flechas y selector), y renombrar un personaje en el guion no actualiza lo marcado a mano.
- Falta autocompletado de nombres de personajes.
- Las fotos viven en la base (comentario `shortcut:` en `src/images.ts`): con miles de fotos conviene pasarlas a Supabase Storage.
- El mapa no guarda los mosaicos para usar sin conexión (la lista de locaciones sí funciona).
- El animatic no tiene sonido, y el video se exporta en `.webm` (Safari en iPhone puede no grabar; ahí avisa).
- Los items (casting, locaciones, mood boards, planos) no tienen bloqueo: si dos personas editan el mismo a la vez, gana el último que guarda.
- En algunos teclados de Android, Backspace podría no unir bloques.
- Si el dispositivo duerme más de 5 min con una escena abierta, otra persona puede tomarla y gana el último cambio que se guarde.
- El cursor de sincronización resta 1 minuto para no perder filas (comentario `shortcut:` en `sync.ts`).
- El parser de Fountain ignora notas, boneyard, énfasis y diálogo doble.

### Prueba piloto (2026-11-28)
`e2e/run.sh` corre 17 pasos como una persona (crear proyecto, escribir con Enter/Tab, rayado, plan, hoja de llamado, casting con foto, mood board, mapa, 3D, dibujo, animatic, Excel, dos columnas, sin scroll horizontal) en **WebKit (iPhone 13)** y **Chromium (Pixel 7)**, con la imagen oficial de Playwright en podman (el WebKit de Playwright no corre directo en Fedora). Pasaron todos, también por http en la red local.
- Arreglos de Safari que salieron de la revisión: ids sin `crypto.randomUUID` en http (`src/id.ts`), regex sin lookbehind (iOS < 16.4), triángulo de `<details>`, zoom de iPhone en campos de menos de 16 px.
- El WebKit de Linux no tiene MediaRecorder: ahí la exportación de video muestra el aviso. Safari real (iOS 14.3+, macOS) sí graba, en `.mp4`: falta confirmarlo en un iPhone.
- Requisito mínimo real: iOS/Safari 15.4 (por `Array.at` y `findLast`).

### En producción (2026-11-28)
- **App:** https://franco704.github.io/filmhelper/ (repo público `Franco704/filmhelper`; cada push a `main` publica solo).
- **Supabase:** proyecto `FIlmHelper` (ref `tzfpflupdjihnmclfywo`, región ca-central-1). `schema.sql` aplicado; las 5 tablas con RLS.
- **Auth:** registro con correo y contraseña **sin confirmar por mail** (el mailer gratis de Supabase manda muy pocos por hora). Site URL = la app; también acepta localhost:5173 y :4173. Si alguna vez se quiere confirmar el correo, hace falta un SMTP propio.
- **Secrets de GitHub:** `SUPABASE_URL` y `SUPABASE_ANON_KEY` (deploy y keepalive). `.env` local con lo mismo (no se sube).
- **Prueba en equipo** (`e2e/team.mjs`, corre con la imagen de Playwright como `e2e/run.sh`): Ana en Chrome y Bruno en Safari contra la base real. Cuentas, invitación, sync de guion, casting y plan, bloqueo de escena y trabajo sin conexión. Pasó en local y en la app publicada. Crea usuarios `piloto-*@filmhelper.test`; borrarlos después con `delete from auth.users where email like 'piloto-%@filmhelper.test'` (los proyectos se borran en cascada).

### Sin probar todavía
- Un teléfono real (en especial: grabar el video del animatic en iPhone y dibujar con el dedo).

## Mapa del código
| Archivo | Qué hace |
|---|---|
| `src/App.tsx` | Router por hash (`#/p/:id/escenas`, `#/p/:id/ajustes`, `#/p/:id/s/:sceneId`, `#/p/:id/imprimir`, `#/cuenta`, `#/unirse/:code`), sincronización periódica y barra de estado |
| `src/db.ts` | Esquema Dexie (`projects`, `scenes`, `boards`, `items`) y mutaciones; cada edición hace `rev++` y `dirty=1` |
| `src/sync.ts` | Cliente Supabase, sync, `joinProject`, lock/unlock y sesión |
| `src/screenplay.ts` | Modelo `Block`, parsers Fountain/FDX, `toFountain`, `parseHeading`, `dayNight`, `splitScenes` |
| `src/Projects.tsx` | Lista de proyectos, crear y unirse con código |
| `src/ProjectView.tsx` | Pestañas Escenas y Equipo/ajustes; importar y exportar |
| `src/SceneEditor.tsx` | Editor de bloques |
| `src/breakdown.ts` | Categorías y colores del desglose, `sceneElements`, `segments` (resaltado), `tally` (totales) |
| `src/Breakdown.tsx` | Pestaña Desglose y rayado de una escena |
| `src/stripboard.ts` | Jornadas, `eighths`/`fmtEighths`, `stripKind` (color), `castNumbers`, `cleanDays`, `moveScene` |
| `src/Stripboard.tsx` | Pestaña Plan de rodaje |
| `src/CallSheet.tsx` | Hoja de llamado de una jornada |
| `src/xlsx.ts` | Escritor mínimo de `.xlsx` (zip + XML) y `download()` |
| `src/PrintScript.tsx` | Vista de impresión y guion a dos columnas |
| `src/images.ts` | Achica fotos a JPEG antes de guardarlas |
| `src/Casting.tsx` | Pestaña Casting; `chosenByRole` para la hoja de llamado |
| `src/places.ts` / `src/Locations.tsx` | Locaciones: datos y helpers / pestaña con mapa (Leaflet) |
| `src/MoodBoard.tsx` | Pestaña Mood boards |
| `src/shots.ts` | Modelo de plano, `orderShots`, lentes (`vfov`/`hfov`), `composeFrame` |
| `src/Shots.tsx` | Pestaña Planos y editor de plano |
| `src/Blocking3D.tsx` | Armado 3D (three.js) |
| `src/Draw.tsx` | Dibujo por capas |
| `src/Animatic.tsx` | Reproductor y exportación a video |
| `src/Account.tsx` | Login, registro y aceptar invitación |
| `src/styles.css` | Tema oscuro; `.script .b-*` define el formato del guion en pantalla y en papel |
| `supabase/schema.sql` | Tablas, RLS y RPCs; se puede volver a correr sin romper nada |

## Convenciones
- Todo se guarda local primero; `dirty`, `rev` y `deleted` (borrado lógico) en cada registro sincronizado.
- `pos` fraccionario para ordenar escenas sin renumerar.
- Los atajos con límite conocido llevan un comentario `// shortcut: <límite>, <cuándo mejorarlo>`.
- No sumar dependencias por pocas líneas. Las dos que se sumaron (Leaflet, three.js) se cargan solo en su pantalla (`lazy`).

## Comandos
```sh
npm run dev       # servidor local (accesible desde el celular en la misma red)
npm test
npm run build     # tsc + vite build
e2e/run.sh        # prueba piloto en Safari y Chrome (ver arriba)
# importar PDF: node e2e/pdf.mjs <url> <carpeta>, con la misma imagen de podman que run.sh
```
