<p align="center"><img src="docs/alphacinema.svg" width="72" alt="AlphaCinema"></p>

# AlphaCinema

Cine, cortos y documentales que se pueden ver **gratis y de forma legal**, todos en un mismo lugar. AlphaCinema no
aloja videos: guarda un índice de cada obra (enlaces a cada fuente, ediciones, subtítulos, licencia y portada) y la
reproduce dentro del sitio con el reproductor oficial de su fuente. El catálogo se arma solo, desde Internet Archive,
Wikidata y canales de cortos de YouTube, y cada ficha muestra de dónde sale y con qué licencia. Parte de
**AlphaSuite** de [Tiny Moon Labs](https://tinymoonlabs.com).

| Inicio | Explorar |
|---|---|
| ![Inicio](docs/inicio.png) | ![Explorar](docs/explorar.png) |

| Ficha | En el celular |
|---|---|
| ![Ficha de una película](docs/ficha.png) | <img src="docs/celular.png" width="260" alt="Ficha en el celular"> |

<sub>Las capturas usan el catálogo de ejemplo que trae el proyecto (películas abiertas de Blender y clásicos de dominio público).</sub>

## Qué tiene

- **Inicio** con un hero que rota entre obras y filas por colección o canal.
- **Explorar** con búsqueda y filtros por colección, tipo, género, década, duración, idioma, subtítulos y licencia.
- **Fichas** con todas las ediciones de una misma obra, el reproductor de cada fuente, subtítulos y la licencia a la vista.
- **Mi lista**: guardá lo que quieras ver; queda en tu navegador.
- **Fuentes y aviso legal**: qué fuentes se usan y cómo se decide si algo es libre.
- **Panel de curaduría** (`/admin/curacion`) para revisar, aprobar o suspender títulos.
- **Ajustes** (`/ajustes`, solo desde la misma PC): probar la conexión a la base y cambiar su dirección.

## Correr

Necesitás Node 22 o más nuevo.

```bash
npm install
cp .env.example .env.local   # completá ADMIN_TOKEN y, si querés, MONGODB_URI
npm run dev                  # http://localhost:3240
```

Sin `MONGODB_URI` el índice se guarda en `data/db.json` y arranca con el catálogo de ejemplo. Para probar sin
escribir nada, ni en disco ni en la base: `OPENCINEMA_DB=:memory: SYNC_DISABLED=1 npm run dev`.

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo en el puerto 3240; sincroniza el índice al arrancar |
| `npm run build` / `npm start` | Compilación y servidor de producción |
| `npm test` | Tests unitarios, de API y del importador (Vitest, sin red) |
| `npm run typecheck` | Tipos de rutas + TypeScript |
| `npm run review:ai` | Revisa con IA (Claude Haiku vía `claude -p`) los ítems dudosos; ver más abajo |
| `npm run db:reset` | Solo sin MongoDB: borra `data/db.json` y se regenera desde la semilla |

### Configuración (`.env.local`)

```ini
ADMIN_TOKEN=una-clave-larga-y-secreta
MONGODB_URI=mongodb+srv://usuario:contraseña@tu-cluster.mongodb.net/alphacinema
CATALOG_MODE=abierto
DEFAULT_COUNTRY=UY
YOUTUBE_API_KEY=
SYNC_YOUTUBE_MAX=500
SYNC_INTERVAL_HOURS=24
PEERTUBE_ALLOWED_HOSTS=
```

| Variable | Para qué |
|---|---|
| `MONGODB_URI` | Base del índice; se usa la base que diga la URI. Sin ella se usa `data/db.json`. Si tu red no resuelve las URI `+srv`, usá la forma `mongodb://host1,host2,host3/base?replicaSet=…`. |
| `ADMIN_TOKEN` | Clave del panel `/admin/curacion`. Sin ella, el panel queda apagado. |
| `CATALOG_MODE` | `abierto` (por defecto): todo se ve aquí. `estricto`: solo se reproduce lo aprobado por un curador. |
| `YOUTUBE_API_KEY` | YouTube Data API v3. Sin clave, de cada canal se traen los últimos 15 videos (RSS); con clave, el catálogo completo (`SYNC_YOUTUBE_MAX`), unas 300 unidades de cuota por día. |
| `SYNC_INTERVAL_HOURS` | Cada cuánto se resincroniza (24 por defecto). `SYNC_DISABLED=1` la apaga. |
| `DEFAULT_COUNTRY`, `PEERTUBE_ALLOWED_HOSTS` | País de las reglas territoriales; instancias de PeerTube permitidas. |

## Stack

- Next.js 16 (App Router, Cache Components, Turbopack) + React 19 + TypeScript
- Tailwind CSS 4, íconos Lucide, tipografías Big Shoulders y Hanken Grotesk
- MongoDB para el índice, que se mantiene completo en memoria: búsquedas y filtros son locales y solo las escrituras van a la base (`src/lib/db.ts`)
- Zod para validar entradas de la API

## De dónde sale el catálogo

La sincronización (`src/lib/sync/`) corre sola al arrancar el servidor si la última tiene más de 24 horas, y después
revisa cada hora. También se puede forzar desde el panel.

1. **Internet Archive**: todo lo que tiene licencia declarada en las colecciones `feature_films`, `silent_films`, `short_films` y `prelinger`, unos 12.600 ítems. Como cualquiera puede marcar un video como libre (por ejemplo, *Tiger Cage* de 1988 figura como CC BY), solo entra lo que además tiene **una segunda señal**:
   - Wikidata registra la obra como de dominio público.
   - Es de la colección Prelinger, que está curada.
   - Se estrenó en 1930 o antes, así que es de dominio público en EE. UU.
2. **Wikidata**: una sola consulta trae, para unas 7.700 películas con ID de Internet Archive, el título en español, el afiche de Wikimedia Commons, el ID de IMDb y el estado de dominio público.
3. **Canales de YouTube que publican cortos**: DUST, Short of the Week, ALTER, Crypt TV y NFB, en total unos 4.500 cortos con la API. Se descartan los avances, las entrevistas, los Shorts, los videos de menos de 2 minutos (5 en Crypt TV, que mezcla clips) y los títulos de contenido adulto. Se verifica que cada video se pueda incrustar.
4. **Semilla curada** (`src/data/seed.ts`): 9 películas abiertas de Blender con licencia citada, versiones de Commons con subtítulos en español, y clásicos verificados a mano.

### Evaluador de derechos

Cada ítem de Internet Archive con licencia declarada recibe un veredicto con su motivo (colección `evaluations`, visible en el panel):

1. **Rechazo con evidencia:** señales de copia comercial (doblaje, rip de BluRay o plataforma, subidores con antecedentes), contenido adulto, avances, obra que Wikidata registra como protegida, o película de 1978 en adelante marcada como dominio público.
2. **Aceptación con evidencia:** Wikidata (por ID de Internet Archive o por título y año), la lista de Wikipedia de películas de dominio público en EE. UU., la colección Prelinger, estreno hasta 1930 u obra del gobierno de EE. UU.
3. **Dudoso:** el resto, sobre todo películas de 1931 a 1977, que son libres solo si nadie renovó el copyright o si se publicaron sin aviso, algo que ningún dato público permite comprobar.

Los dudosos se pueden revisar con IA: `npm run review:ai` manda tandas de 50 a Claude Haiku con `claude -p` (sin
herramientas ni configuración local, 6 en paralelo; usa tu sesión de Claude Code, no una API key) y guarda cada
veredicto en `ai_reviews`. En la siguiente sincronización, la IA solo decide sobre dudosos:

- Acepta si la IA responde «libre» con confianza de 0,7 o más.
- Rechaza si responde «protegida» con 0,75 o más, o si no es una película.
- Todo lo demás sigue dudoso.

Opciones del script: `--limit`, `--batch`, `--concurrency`, `--model`, `--dry` y `--force`.

Lo automático que una fuente deja de aportar pasa a borrador, sin borrarse, y vuelve si reaparece. No se retira nada
de una fuente que ese día respondió con error.

Las copias de una misma obra se agrupan como **ediciones de una sola ficha**, con hasta 3 por obra, la más vista
primero. Si la obra ya existe en la semilla, la copia se suma como edición de esa ficha.

Una segunda corrida no duplica nada y respeta lo que haya decidido un curador: estado de publicación, pruebas técnicas
y evidencia revisada.

**Portadas:** el afiche de Wikidata y Commons cuando existe. Si no, la miniatura de Internet Archive o la de YouTube,
que se muestran enteras sobre un fondo desenfocado. Todas las fichas tienen imagen.

## Reglas que hace cumplir el código

- **Modos de reproducción** (`src/lib/rights.ts`):
  - En `abierto` se reproduce todo aquí, salvo que los derechos estén rechazados o el reproductor esté marcado como roto o restringido.
  - En `estricto` hacen falta evidencia aprobada por un curador, el territorio confirmado y la prueba técnica superada.
- **Nunca iframes con URLs arbitrarias** (`src/lib/providers.ts`): se guardan IDs y la URL del player la arma un adaptador con validación estricta (YouTube `youtube-nocookie`, Vimeo con `dnt=1`, Internet Archive, y PeerTube solo de instancias permitidas).
- **CSP con lista cerrada** en `next.config.ts`.
- **Privacidad:** ningún reproductor de terceros se carga hasta que tocás «Reproducir».
- **Sin SSRF:** los importadores solo consultan URLs fijas de cada servicio.

## Curaduría

`/admin/curacion` pide la clave `ADMIN_TOKEN`. Desde ahí podés:

- Ver el estado de la sincronización y forzarla.
- Importar un ítem puntual de Internet Archive.
- Probar reproductores y aprobar o rechazar derechos con una checklist de 10 puntos.
- Publicar o suspender títulos y resolver los reportes (`POST /api/report`, 5 por minuto por IP).

Cada decisión queda en el registro de auditoría.

## API

| Ruta | Descripción |
|---|---|
| `GET /api/catalog` | `q`, `type`, `genre`, `source`, `decade`, `yearFrom`, `yearTo`, `duration`, `language`, `subtitles`, `provider`, `license`, `sort`, `page`, `pageSize`, `ids` |
| `GET /api/titles/:slug` | Ficha, ediciones con su evidencia y obras relacionadas |
| `GET /api/titles/:slug/availability` | Opciones de reproducción resueltas (`country` opcional) |
| `GET /api/sources` | Fuentes y su modo de integración |
| `POST /api/report` | Reporte o reclamo de derechos |
| `POST /api/admin/review` | Acciones de curaduría y `sync` (requiere sesión) |

## Límites conocidos

- Las sinopsis de lo importado vienen de la fuente, en inglés, sin traducir.
- Lo importado de Internet Archive queda «sin probar»: si un reproductor falla, la ficha ofrece abrir la fuente y se puede marcar desde el panel.
- El rate limit es en memoria: sirve para una sola instancia.
- No hay tests E2E.
- El modo `abierto` es más permisivo. Antes de abrirlo al público conviene una revisión jurídica y pasar a `estricto`.

## Licencia

MIT © missingus3r. Las películas no son parte del proyecto: cada una tiene su propia licencia, que se muestra en su ficha.
