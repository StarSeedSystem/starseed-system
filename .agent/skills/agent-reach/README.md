# Agent-Reach Skill para StarSeed OS

## Instalación

La skill ya está integrada en StarSeed OS como `iatool-agent-reach` (ficha de la Biblioteca preinstalada en `SEED_VERSION 17`). No requiere instalación manual.

Para usar la skill en un agente del enjambre:

```bash
# La skill está en .agent/skills/agent-reach/
# Se carga automáticamente por el orquestador cuando un agente la necesita
```

## Ejemplo de Uso

### Prompt para un Agente del Enjambre

```text
Usa la skill agent-reach para buscar información sobre "StarSeed OS arquitectura descentralizada" en GitHub y leer el README principal del repositorio.
```

### Flujo de Trabajo en el Enjambre

1. **El agente recibe la tarea** que requiere acceso a contenido de plataformas (GitHub, YouTube, Bilibili, Web, etc.)
2. **El agente invoca la skill** diciendo: "using the agent-reach skill (channel github)"
3. **La skill resuelve la capacidad** mediante el proxy `/api/agent-reach/github-read` o `/api/agent-reach/web-search`
4. **El proxy valida** la entrada (SSRF, argumentos) y lanza `agent-reach` binario
5. **El resultado vuelve** como JSON con `ok: true` y `items[]` en Markdown listo para usar

## Estructura de la Skill

```
agent-reach/
├── SKILL.md              — Instrucciones core y flujo de trabajo (v1.6.0)
├── README.md             — Este archivo
├── references/
│   ├── capabilities.md   — Qué puede y no puede obtener cada canal
│   ├── maintenance.md    — Actualización, doctor, navegador, claves, desinstalación
│   └── sessions.md       — Login, logout, cambio de cuenta, navegador dedicado
└── LICENSE               — MIT (copia de Panniantong/Agent-Reach)
```

## Cómo Funciona en StarSeed OS

### Capas de Integración

| Capa | Qué Hace | Archivo |
|------|----------|---------|
| **API Proxy** | Recibe POST/GET, valida sesión Supabase, rate-limit, resuelve binario, lanza `agent-reach` | `src/app/api/agent-reach/[capability]/route.ts` |
| **Módulo Puro** | Mapea capacidades → argv, valida entrada (SSRF), parsea JSON v1.6 | `src/lib/integrations/agent-reach-comandos.ts` |
| **Tests** | 37 pruebas: capacidades, validación SSRF, parsing JSON, errores | `src/lib/integrations/__tests__/agent-reach-comandos.test.ts` |

### Capacidades Disponibles (IDs aceptados por el proxy)

| ID del Cliente | ID Legacy | Canal | Acción | Entrada |
|---|---|---|---|---|
| `web-search` | `search` | web | search | `q` (query) |
| `read-web` | `web`, `rss` | web | read | `url` |
| `youtube-transcript` | `youtube` | youtube | subtitle | `url` |
| `github-read` | `github` | github | read | `ref` (owner/repo o URL) |
| `bilibili` | — | bilibili | search | `q` |
| `health` | — | — | version | — |

> **Canales con sesión (R1 - bloqueados por defecto):** `reddit`, `reddit-search`, `twitter`, `linkedin`, `facebook`, `instagram`, `xiaohongshu`, `boss`, `xueqiu`. Solo se activan con `STARSEED_AGENT_REACH_LOGIN=1`.

### Validaciones de Seguridad

- **SSRF bloqueado**: hosts locales (`localhost`, `127.0.0.1`), privados (`10.x`, `172.16-31.x`, `192.168.x`), metadatos de nube (`169.254.169.254`, `metadata.google.internal`), IPv6 link-local/ULA
- **Argumentos**: no pueden empezar por `-`, longitud máxima (300 para queries, 2048 para URLs/refs), sin caracteres de control
- **Esquemas**: solo `http:` y `https:`, sin credenciales en URL

### Respuesta Estándar

```json
{
  "ok": true,
  "content": "### Título\n\nContenido\n\nFuente: https://...",
  "items": [
    { "title": "Título", "url": "https://...", "author": "...", "published_at": "...", "text": "Contenido" }
  ],
  "meta": { "capability": "github-read" }
}
```

### Manejo de Errores

| `error.code` | Acción del Agente |
|---|---|
| `NEED_SETUP` | Indicar al usuario: `uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip` |
| `NEED_LOGIN` | Entregar resultados públicos ya obtenidos; no pedir login |
| `UPSTREAM_BROKEN` | Informar plataforma no disponible; no reintentar en bucle |
| `TIMEOUT` | No reintentar; sugerir `agent-reach doctor --text` |
| `RATE_LIMITED` | Esperar `retry_after_seconds`; no cambiar backend |
| `PLATFORM_BLOCKED` | Detener; usuario resuelve en página oficial |
| `BUSY` | Reintentar luego; no cerrar ventana de login |
| `NOT_FOUND` | Verificar enlace/ID |
| `BAD_INPUT` | Corregir argumentos; `agent-reach channels` para uso |

## Reglas de Uso en el Enjambre

1. **Primero herramientas propias**: usa `web-search`/`web-fetch` nativas para contenido público; Reach cubre huecos
2. **Un canal por invocación**: di "using the agent-reach skill (channel X)" antes de actuar
3. **Solo lectura**: nunca post, comment, like, message; nunca logueas por el usuario
4. **Resultados públicos primero**: si el usuario salta login, entrega lo público ya recogido
5. **Una invocación por tarea**: no encadenes múltiples llamadas en una sola tarea del enjambre

## Variables de Entorno (Solo Nombres)

- `STARSEED_AGENT_REACH_BIN` — ruta al binario `agent-reach` (opcional, se resuelve solo)
- `STARSEED_AGENT_REACH_LOGIN` — `"1"` para habilitar canales con sesión (R1)
- `STARSEED_LOCAL` — `"1"` para modo neurona local sin sesión Supabase
- `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` — para validación de sesión

## Verificación

```bash
# Tests del módulo puro
npx vitest run src/lib/integrations/__tests__/agent-reach-comandos.test.ts

# Health check del proxy (requiere servidor Next.js corriendo)
curl http://localhost:9002/api/agent-reach/health
```

## Referencias

- **SKILL.md**: Instrucciones completas de la skill (v1.6.0)
- **references/capabilities.md**: Qué obtiene cada canal (público vs Reach vs verificado)
- **references/maintenance.md**: Actualizar, diagnosticar, claves, desinstalar
- **references/sessions.md**: Login, logout, navegador dedicado, perfiles
- **Repo upstream**: https://github.com/Panniantong/Agent-Reach (MIT)
- **Contrato de integración**: `architecture/repos-libreria-1025.md` §3.1 (ficha `iatool-agent-reach`)