# Agent Reach Skill

## Install

```bash
# Instala Agent Reach globalmente con uv (recomendado)
uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip

# Verifica la instalación
agent-reach version
```

> **Nota:** El paquete `agent-reach` de PyPI **NO** es este proyecto. No uses `pip install agent-reach` ni `npx agent-reach`.

## Qué Hace

Esta skill proporciona acceso de **solo lectura** a contenido de plataformas mediante el CLI `agent-reach` (v1.6). Úsala cuando:

- El usuario menciona o pega un enlace de: Xiaohongshu, Bilibili, Twitter/X, Reddit, YouTube (subtítulos, transcripciones), GitHub, V2EX, Xueqiu/cotizaciones, LinkedIn/Boss Zhipin empleos, Instagram, Facebook o podcasts de Xiaoyuzhou
- Dices "busca / consulta / lee este enlace" y tu búsqueda web integrada o fetch no están disponibles, fallan o no obtienen el cuerpo
- Quieres instalar, añadir/eliminar una plataforma, iniciar/cerrar sesión, verificar estado, actualizar o desinstalar Agent Reach

**No hace:** publicar, comentar, dar like, enviar mensajes u otras escrituras; nunca inicia sesión por el usuario ni pide contraseñas.

**Preferencia:** Usa tus propias herramientas para contenido público; Reach cubre los huecos.

## Canales Disponibles

| Canal | Nivel | Acciones | Login |
|-------|-------|----------|-------|
| bilibili | default | search, read, hot, subtitle | `agent-reach login bilibili` |
| boss | optional | search, read | `agent-reach login boss` |
| facebook | experimental | search, profile | `agent-reach login facebook` |
| github | default | search, read | - |
| instagram | experimental | search, profile, posts | `agent-reach login instagram` |
| linkedin | optional | jobs, read | `agent-reach login linkedin` |
| reddit | optional | search, read, subreddit | `agent-reach login reddit` |
| twitter | experimental | search, profile, tweets, thread | `agent-reach login twitter` |
| v2ex | default | hot, node, read, user | - |
| web | default | search, read | - |
| xiaohongshu | optional | search, read, comments | `agent-reach login xiaohongshu` |
| xiaoyuzhou | optional | transcribe | - |
| xueqiu | optional | quote, search, hot_posts, hot_stocks | `agent-reach login xueqiu` |
| youtube | default | read, search, subtitle, transcribe | - |

Canales `default` se instalan por defecto y pueden eliminarse; las actualizaciones nunca reinstalan uno eliminado.

## Uso Básico

```bash
# Ver canales y acciones disponibles
agent-reach channels

# Buscar en la web (multi-backend gratis)
agent-reach web search "rust async" --limit 5

# Leer una página web / X / Reddit / GitHub / genérico
agent-reach read-web "https://example.org/articulo"

# Transcripción de YouTube
agent-reach youtube-transcript "https://youtu.be/VIDEO_ID"

# Leer archivo/repo de GitHub
agent-reach github-read "https://github.com/usuario/repo"

# Buscar en Bilibili
agent-reach bilibili search "rust async"

# Salud del proxy / versión del CLI
agent-reach health
```

## Integración en StarSeed OS

En StarSeed OS, la skill se expone a través de:

1. **Proxy API** (`/api/agent-reach/<capacidad>`) — ejecuta el CLI local si está en la neurona, o degrada limpio (Vercel)
2. **Cliente TypeScript** (`src/lib/integrations/clients/agent-reach.ts`) — funciones puras para invocar el proxy
3. **Catálogo de capacidades** (`src/lib/integrations/agent-reach-comandos.ts`) — mapa de IDs a argv, validación SSRF y lectura del JSON

### Capacidades del Proxy (IDs exactos)

| ID | Descripción | Entrada | Ejemplo |
|----|-------------|---------|---------|
| `web-search` / `search` | Buscar en web | `q` / `query` | `{q: "starseed", limit: 3}` |
| `read-web` / `web` / `rss` | Leer URL | `url` / `feed` | `{url: "https://..."}` |
| `youtube-transcript` / `youtube` | Subtítulos YouTube | `url` | `{url: "https://youtu.be/..."}` |
| `github-read` / `github` | Leer GitHub | `url` / `repo` | `{repo: "usuario/repo"}` |
| `bilibili` | Buscar Bilibili | `q` | `{q: "música"}` |
| `reddit` / `reddit-search` | Leer Reddit (requiere login) | `url` | `{url: "https://reddit.com/..."}` |
| `twitter` | Leer Twitter (requiere login) | `url` | `{url: "https://x.com/..."}` |
| `health` | Versión del CLI | — | `{}` |

> **R1:** Canales con sesión (Reddit, Twitter, etc.) están **apagados** salvo `STARSEED_AGENT_REACH_LOGIN=1` en la neurona.

### Cliente TypeScript (uso en código)

```typescript
import { web_search, read_web, read_youtube, read_github, read_reddit, health } from "@/lib/integrations/clients/agent-reach";
import type { IntegrationConfig } from "@/lib/integrations/types";

const cfg: IntegrationConfig = { /* ... */ };

// Buscar en la web
const busqueda = await web_search(cfg, { q: "StarSeed OS", limit: 5 });

// Leer página web
const pagina = await read_web(cfg, { url: "https://starseed-os.vercel.app" });

// Transcripción de YouTube
const video = await read_youtube(cfg, { url: "https://youtu.be/dQw4w9WgXcQ" });

// Leer GitHub
const repo = await read_github(cfg, { url: "https://github.com/StarSeedSystem/starseed-system" });

// Leer Reddit (si login habilitado)
const reddit = await read_reddit(cfg, { url: "https://www.reddit.com/r/rust/comments/..." });

// Health check
const salud = await health(cfg);
```

### Respuesta Estándar (IntegrationResult)

```typescript
// Éxito
{ ok: true, data: { content: "# Markdown con fuentes", items: [{ title, url, author, published_at, text }] } }

// Fallo normal (p.ej. NEED_LOGIN_BLOQUEADO, TIMEOUT, RATE_LIMITED)
{ ok: false, error: "mensaje humano", data: { code: "CODIGO", hint: "pista del origen", motivo: "MOTIVO" } }
```

Los códigos de error del CLI (`NEED_SETUP`, `NEED_LOGIN`, `UPSTREAM_BROKEN`, `TIMEOUT`, `RATE_LIMITED`, `PLATFORM_BLOCKED`, `BUSY`, `NOT_FOUND`, `BAD_INPUT`) llegan **tal cual** con su `hint`.

## Flujo de Trabajo Recomendado

1. **Contenido público primero**: Usa tus herramientas de búsqueda/lectura nativas (`site:dominio`). Revisa cuerpo, comentarios y subtítulos por separado; si bastan, responde directo sin añadir canales ni loguear.
2. **Usa Reach cuando**: tus herramientas no están disponibles, el resultado falta lo que el usuario necesita, o el usuario quiere una acción de sitio que un canal declara.
3. **¿Dudas de acciones/parámetros?** Ejecuta `agent-reach channels`.
4. **Canal añadido** (uno por defecto, o con `add`): envía search/read directo a su herramienta de sitio. Canales no añadidos: search/read intentan acceso web público anónimo; resultados marcan `backend: public-web`. `--backend public-web` limita a web pública; `--backend <backend>` elige herramienta de sitio.
5. **Nombre de plataforma o enlace solo identifica la fuente**; nunca dispara install ni login por sí solo.
6. **Fragmentos, caparazones de página, contadores de comentarios y listas de pistas de subtítulos NO son cuerpo, comentarios ni subtítulos**; di cuáles tienes. Si el usuario salta el login, entrega igual los resultados públicos ya obtenidos.

## Gestión de Agent Reach

| Usuario dice | Ejecutas |
|--------------|----------|
| Añadir plataforma | `agent-reach add <canal>`; dependencias se instalan solas. Di al usuario solo lo que debe hacer (loguear o dar clave) |
| Eliminar plataforma | `agent-reach remove <canal>` |
| Iniciar sesión / sesión expirada | `agent-reach login <canal>`; el usuario se loguea en la ventana que se abre |
| Cerrar sesión | `agent-reach logout <canal>` |
| Estado / qué funciona | `agent-reach doctor --text`; para prueba en vivo `agent-reach check <canal> --text` |
| Actualizar / upgrade | `agent-reach update` |
| Desinstalar | muestra `agent-reach uninstall --dry-run` primero, luego `agent-reach uninstall` al confirmar |
| Otra IA debe usarlo | `agent-reach skill link <carpeta skills de esa IA>`; `agent-reach skill` muestra dónde está ahora |

## Estructura de la Skill

```
agent-reach/
├── SKILL.md              # Instrucciones núcleo y flujo (este archivo se copia del upstream)
├── README.md             # Este archivo
├── LICENSE               # MIT
├── references/           # Documentación de referencia
│   ├── capabilities.md   # Qué puede/cada plataforma (límites declarados)
│   ├── maintenance.md    # Actualización, doctor, navegador, claves, desinstalar
│   └── sessions.md       # Login, logout, cambio de cuenta, navegador dedicado
└── examples/             # Ejemplos de uso (ver abajo)
    ├── basic-usage.ts    # Uso básico del cliente TypeScript
    ├── error-handling.ts # Manejo de errores del CLI
    └── swarm-integration.ts # Integración en tareas del enjambre
```

## Cómo Funciona (Interno)

Al activarse, el agente sigue este flujo:

### 1. **Descubrimiento y Planificación**
- Lista canales con `agent-reach channels`
- Identifica qué canal cubre la plataforma objetivo
- Planifica la acción (search/read/subtitle/etc.)

### 2. **Validación de Entrada (SSRF-safe)**
- Rechaza hosts locales, privados, metadata cloud (`localhost`, `10.x`, `172.16-31.x`, `192.168.x`, `169.254.x`, `100.64-127.x`, `metadata.google.internal`, IPv6 link-local/ULA)
- Rechaza URLs con credenciales, protocolos no http/https, argumentos que empiezan por `-`
- Longitud máxima: query 300 chars, URL/ref 2048 chars

### 3. **Ejecución**
- Resuelve binario: `STARSEED_AGENT_REACH_BIN` → `~/.local/bin/agent-reach` → `/usr/local/bin/agent-reach` → `which agent-reach`
- Spawn **sin shell**, timeout 45s, salida acotada 2MB
- Parsea JSON de salida v1.6 (tolera ruido antes/después)

### 4. **Manejo de Errores**
- `NEED_SETUP`: falta dependencia/clave → `agent-reach add <canal>` o `configure <clave>`
- `NEED_LOGIN`: canal pide login (R1 apagado) → usuario ejecuta `agent-reach login <canal>`
- `UPSTREAM_BROKEN`: plataforma cambió/falla → `agent-reach update` tras acuerdo
- `TIMEOUT`/`RATE_LIMITED`/`PLATFORM_BLOCKED`/`BUSY`: parar, no reintentar en bucle
- `NOT_FOUND`: recurso no existe
- `BAD_INPUT`: argumentos inválidos → `agent-reach channels` para uso

### 5. **Entrega**
- `ok: true` → `content` (Markdown con fuentes) + `items[]` (estructura)
- `ok: false` → `error` + `data.{code, hint, motivo}` para ramificación

## Requisitos Previos

- **Node.js 18+** (para el proxy API en la neurona)
- **uv** (para instalar Agent Reach: `uv tool install ...`)
- **Python 3.10+** (requerido por Agent Reach internamente)
- **Cuenta Supabase** (para autenticación en el proxy `/api/agent-reach/*`)
- **Neurona local** con `STARSEED_LOCAL=1` o token Bearer válido

## Inicio Rápido en StarSeed OS

### 1. Instalar Agent Reach en la neurona

```bash
# En la Mac / neurona local
uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip

# Verificar
agent-reach version
agent-reach channels
```

### 2. Probar desde el CLI local

```bash
# Búsqueda web
agent-reach web search "StarSeed OS" --limit 3

# Leer página
agent-reach read-web "https://starseed-os.vercel.app"

# YouTube
agent-reach youtube-transcript "https://youtu.be/VIDEO_ID"
```

### 3. Probar vía API (requiere sesión)

```bash
# Con token de Supabase
TOKEN=$(supabase auth token)  # o usa tu método

curl -X POST http://localhost:9002/api/agent-reach/web-search \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"q": "StarSeed OS", "limit": 3}'
```

## Buenas Prácticas

1. **Solo lectura**: Nunca publicar, comentar, dar like o mensaje.
2. **Nunca loguear por el usuario**: Ni pedir ni imprimir contraseñas, cookies u otras credenciales.
3. **Consultas ordinarias nunca cambian dependencias** ni actualizan automáticamente.
4. **Público primero**: Usa herramientas nativas antes que Reach; Reach cubre huecos.
5. **Resultados parciales**: Si el usuario salta login, entrega lo público ya obtenido.
6. **SSRF**: La validación bloquea hosts locales/privados/metadata; no la evites.
7. **Rate limiting**: El proxy limita a 30 req/min por usuario; respeta `retry_after_seconds`.
8. **Versión**: Cualquier resultado con `meta.update` indica versión nueva; menciónalo una vez por conversación y pregunta antes de `agent-reach update`.

## Solución de Problemas

### "agent-reach no está instalado en esta neurona"
Instala con `uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip` (queda en `~/.local/bin`). Verifica con `agent-reach version`.

### "Canal con sesión apagado (R1)"
Los canales Reddit, Twitter, LinkedIn, Facebook, Instagram, Xiaohongshu, Boss, Xueqiu requieren `STARSEED_AGENT_REACH_LOGIN=1` en la neurona. En producción (Vercel) **nunca** se activan.

### "El origen tardó demasiado" / TIMEOUT
Aumenta timeout en `TIEMPO_MS` (proxy) o verifica conectividad de red. No reintentes en bucle.

### "El origen limita las peticiones" / RATE_LIMITED
Espera `retry_after_seconds`; no cambies de backend.

### "La plataforma bloquea la lectura" / PLATFORM_BLOCKED
La plataforma pide verificación (captcha/risk check). El usuario la resuelve en la página oficial. No cambies de cuenta ni backend.

### "Agent-Reach está ocupado" / BUSY
El navegador estuvo lleno 2 min en cola, o hay ventana de login abierta. Reintenta luego, o tras confirmar login; no cierres ventana ni cambies perfil.

### Resultados vacíos / BAD_OUTPUT
¿Versión anterior a 1.6? Ejecuta `agent-reach update`.

## Lecturas Adicionales

- [Repositorio oficial Agent-Reach](https://github.com/Panniantong/Agent-Reach)
- [SKILL.md](./SKILL.md) — Instrucciones núcleo (copia de upstream v1.6)
- [Capacidades por plataforma](./references/capabilities.md)
- [Mantenimiento y desinstalar](./references/maintenance.md)
- [Sesiones y navegador dedicado](./references/sessions.md)
- [Integración en StarSeed OS: `src/lib/integrations/agent-reach-comandos.ts`](../integrations/agent-reach-comandos.ts)
- [Cliente TypeScript: `src/lib/integrations/clients/agent-reach.ts`](../integrations/clients/agent-reach.ts)
- [Proxy API: `src/app/api/agent-reach/[capability]/route.ts`](../app/api/agent-reach/[capability]/route.ts)

## Licencia

MIT — Ver [LICENSE](./LICENSE)