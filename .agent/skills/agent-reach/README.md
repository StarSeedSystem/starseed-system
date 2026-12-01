# Agent Reach — Skill para el Enjambre StarSeed OS

## Propósito

Esta skill expone **sentidos web gratuitos** (búsqueda, lectura, transcripciones) para los agentes del enjambre mediante **Agent-Reach v1.6** (CLI local + proxy `/api/agent-reach/<capacidad>`).

**Regla de oro:** Usa tus propias herramientas de búsqueda/lectura primero. Agent-Reach cubre los huecos: cuando tus herramientas no están disponibles, fallan o no devuelven el cuerpo que el usuario necesita.

---

## Instalación en la neurona (requisito previo)

```bash
# SOLO uv tool install — el paquete «agent-reach» de PyPI NO es este proyecto
uv tool install https://github.com/Panniantong/Agent-Reach/releases/latest/download/agent-reach.zip
# Queda en ~/.local/bin/agent-reach
```

El proxy lo resuelve automáticamente desde:
1. `STARSEED_AGENT_REACH_BIN` (variable de entorno)
2. `~/.local/bin/agent-reach`
3. `/usr/local/bin/agent-reach`
4. `which agent-reach`

---

## Capacidades expuestas (IDs exactos para el proxy)

| ID del proxy | Canal Agent-Reach | Acción | Entrada | ¿Requiere sesión? |
|--------------|-------------------|--------|---------|-------------------|
| `web-search` | `web` | `search` | `q` / `query` + `limit` (1-20) | No |
| `search` | `web` | `search` | `q` / `query` + `limit` | No |
| `read-web` | `read` | `read` | `url` / `feed` / `repo` | No |
| `web` | `read` | `read` | `url` / `feed` / `repo` | No |
| `rss` | `read` | `read` | `url` / `feed` / `repo` | No |
| `youtube-transcript` | `youtube` | `subtitle` | `url` | No |
| `youtube` | `youtube` | `subtitle` | `url` | No |
| `github-read` | `github` | `read` | `url` / `repo` | No |
| `github` | `github` | `read` | `url` / `repo` | No |
| `bilibili` | `bilibili` | `search` | `q` | No |
| `health` | — | `version` | (ninguna) | No |

**Canales con sesión (R1 — APAGADOS por defecto):**
- `reddit`, `reddit-search`, `twitter` — Solo se activan con `STARSEED_AGENT_REACH_LOGIN=1` en la neurona. El proxy devuelve `NEED_LOGIN_BLOQUEADO` (HTTP 403) si se intentan sin esa variable.

---

## Cliente TypeScript (puro, sin red) — `src/lib/integrations/clients/agent-reach.ts`

```typescript
import { web_search, read_web, read_youtube, read_github, health } from "@/lib/integrations/clients/agent-reach";
import type { IntegrationConfig } from "@/lib/integrations/types";

const cfg: IntegrationConfig = { /* ... */ };

// Buscar en la web (multi-backend gratis)
const busqueda = await web_search(cfg, { q: "StarSeed OS arquitectura", limit: 5 });

// Leer página web / X / Reddit / GitHub / genérico
const pagina = await read_web(cfg, { url: "https://example.org/articulo" });

// Transcripción de YouTube
const transcript = await read_youtube(cfg, { url: "https://youtu.be/abc123" });

// Leer archivo/repo de GitHub
const repo = await read_github(cfg, { url: "https://github.com/owner/repo/path/to/file.ts" });

// Salud del proxy (¿está agent-reach en esta neurona?)
const salud = await health(cfg);
```

**Respuesta (`IntegrationResult`):**
```typescript
// Éxito
{ ok: true, data: { content: "# Markdown con fuentes", items: [{ title, url, author, published_at, text }] } }

// Fallo normal (nunca lanza)
{ ok: false, error: "El origen tardó demasiado.", data: { code: "TIMEOUT", hint: "pista del origen", motivo: undefined } }

// R1: canal con sesión bloqueado
{ ok: false, error: "Canal con sesión apagado (R1): solo canales públicos sin iniciar sesión.", data: { motivo: "NEED_LOGIN_BLOQUEADO" } }
```

**Códigos de error que pasan TAL CUAL desde Agent-Reach:**
`NEED_SETUP` · `NEED_LOGIN` · `UPSTREAM_BROKEN` · `TIMEOUT` · `RATE_LIMITED` · `PLATFORM_BLOCKED` · `BUSY` · `NOT_FOUND` · `BAD_INPUT`

---

## Flujo de uso para agentes del enjambre

### 1. Verificar salud al inicio
```typescript
const salud = await health(cfg);
if (!salud.ok) {
  // Agent-Reach no está instalado → devolver hint de instalación
  return { ok: false, error: "agent-reach no está instalado.", hint: HINT_INSTALACION };
}
```

### 2. Usar capacidades públicas primero (sin sesión)
```typescript
// Búsqueda general
const r = await web_search(cfg, { q: "término", limit: 10 });
if (r.ok) return r.data.content; // Markdown listo para usar

// Lectura de URL concreta
const r = await read_web(cfg, { url: "https://..." });
if (r.ok) return r.data.content;
```

### 3. Manejar errores según código
```typescript
if (!r.ok) {
  switch (r.data?.code) {
    case "NEED_SETUP":
      // Falta configurar canal o clave → avisar al usuario
      break;
    case "NEED_LOGIN":
      // El canal pide login → R1 lo bloquea, entregar lo público que haya
      break;
    case "RATE_LIMITED":
      // Esperar retry_after_seconds, no cambiar backend
      break;
    case "PLATFORM_BLOCKED":
      // Usuario resuelve en página oficial, no cambiar cuentas
      break;
    case "TIMEOUT":
    case "BUSY":
      // Reintentar luego, no en bucle
      break;
    case "UPSTREAM_BROKEN":
      // Actualizar una vez si el usuario acepta: `agent-reach update`
      break;
  }
}
```

### 4. YouTube y GitHub — capacidades dedicadas
```typescript
// YouTube: usa read_youtube (subtítulos/transcripción)
const r = await read_youtube(cfg, { url: "https://youtu.be/..." });

// GitHub: usa read_github (archivos, repos, issues, PRs)
const r = await read_github(cfg, { url: "https://github.com/owner/repo" });
// o con owner/repo
const r = await read_github(cfg, { url: "owner/repo/path/file.ts" });
```

---

## Reglas rojas (NUNCA violar)

1. **Solo lectura.** Nunca publicar, comentar, dar like, enviar mensajes.
2. **Nunca iniciar sesión por el usuario.** `agent-reach login <canal>` abre la ventana; el usuario se loguea solo. No pidas ni imprimas contraseñas, cookies ni credenciales.
3. **Consultas ordinarias nunca cambian dependencias ni actualizan automáticamente.**
4. **Canales con sesión (R1) están APAGADOS.** `reddit`, `twitter`, `linkedin`, `facebook`, `instagram`, `xiaohongshu`, `boss`, `xueqiu` — Solo se usan si la neurona tiene `STARSEED_AGENT_REACH_LOGIN=1` y el usuario ya se logueó.
5. **En `PLATFORM_BLOCKED`, `RATE_LIMITED`, `NEED_LOGIN` o `BUSY`: parar.** No reintentar con otras cuentas, backends ni navegadores.
6. **Resultados públicos primero.** Si el usuario salta el login, entrega lo que ya se obtuvo por vía pública.

---

## Arquitectura del proxy (`/api/agent-reach/[capability]`)

- **Runtime:** Node.js (usa `spawn` de `node:child_process`)
- **Autenticación:** Sesión Supabase obligatoria (Bearer) o `STARSEED_LOCAL=1` en la neurona
- **Rate limit:** 30 peticiones/minuto por usuario
- **Timeout:** 45 s por llamada
- **Salida máxima:** 2 MB (stdout), 4 KB (stderr)
- **SSRF:** Bloquea hosts locales, privados, metadata, credenciales en URL, protocolos no http/https
- **Validación:** Argumentos sin guión inicial, longitud acotada, sin caracteres de control

---

## Testing (vitest)

```bash
# Tests del mapa de capacidades y validación
npx vitest run src/lib/integrations/__tests__/agent-reach-comandos.test.ts

# Tests del cliente (respuesta del proxy)
npx vitest run src/lib/integrations/__tests__/agent-reach-cliente.test.ts
```

**Tests existentes cubren:**
- Mapeo de IDs cliente/viejos → argv de Agent-Reach v1.6
- Límites acotados (1-20)
- Capacidades desconocidas / herencia de Object rechazadas
- Canales con sesión bloqueados salvo `login=true` (R1)
- SSRF: localhost, RFC1918, metadata, IPv6 ULA, credenciales, protocolos inválidos
- Argumentos con guión, longitud, controles, vacío
- Parsing JSON tolerante a ruido, basura, códigos de error con hint
- Hint de instalación menciona `uv tool install` y NO `pip` ni `npx`
- Cliente: éxito, fallo CLI, 403 R1, hint instalación, cuerpo no-JSON
- Salud: CLI presente/ausente

---

## Integración en skills.ts (capacidad `web-senses`)

La capacidad `web-senses` ya está mapeada en `src/ai/astraura/skills.ts` → `iatool-agent-reach`.
Los agentes que declaren `web-senses` en su configuración tendrán acceso a estas herramientas vía el router de Aurora.

---

## Referencias

- **SKILL.md** — Skill original de Panniantong/Agent-Reach v1.6 (MIT)
- **references/capabilities.md** — Qué puede cada canal (público vs Reach vs verificado)
- **references/sessions.md** — Login, profesional browser, logout, remove
- **references/maintenance.md** — Update, doctor, check, browser, uninstall
- **architecture/repos-libreria-1025.md §3.1** — Contrato de integración
- **src/lib/integrations/agent-reach-comandos.ts** — Módulo puro: capacidades → argv, validación, lectura JSON
- **src/lib/integrations/clients/agent-reach.ts** — Cliente TypeScript puro
- **src/app/api/agent-reach/[capability]/route.ts** — Proxy Next.js

---

## Ejemplo completo de uso en un agente

Ver `examples/agent-reach-ejemplo.ts` (creado junto a este README).